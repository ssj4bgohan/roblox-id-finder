import { demoLookup } from "./demo";
import { lookupErrorMessage } from "./lookup-errors";
import type {
  LookupErrorCode,
  LookupResponse,
  LookupResult,
  RobloxUser,
  RobloxUserStats,
} from "./types";

const USERS_API = "https://users.roblox.com";
const THUMBS_API = "https://thumbnails.roblox.com";
const FRIENDS_API = "https://friends.roblox.com";
const GROUPS_API = "https://groups.roblox.com";
const PROFILE_API = "https://apis.roblox.com/profile-platform-api/v1/profiles/get";
/** Fallback público quando o limite de 30 GETs/min do host oficial é atingido. */
const USERS_PROXY = "https://users.roproxy.com";

const USER_AGENT =
  "roblox-id-finder/2.0 (+https://github.com/ssj4bgohan/roblox-id-finder)";
const CACHE_TTL = 10 * 60 * 1000;
const MAX_TERMS = 50;
const REQUEST_TIMEOUT = 6_000;
const REQUEST_EXPECTED = 2;
/** 2s, 5s e 10s — o mesmo backoff vale para as chamadas de detalhes. */
const RETRY_DELAYS = [2_000, 5_000, 10_000];
/** O endpoint de estatísticas atende no máximo 20 contas por chamada. */
const STATS_MAX_IDS = 20;
const BATCH_LIMIT = 200;
/** O GET individual aceita 30 IDs/min por IP; reservamos essa cota. */
const DETAIL_LIMIT = 30;
const DETAIL_WINDOW = 60_000;

class UpstreamError extends Error {
  status: number;
  network: boolean;

  constructor(message: string, status: number, network = false) {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
    this.network = network;
  }
}

/* ---------------------------------------------------------------- */
/* Cache de 10 minutos (memória + Cache API do Cloudflare)           */
/* ---------------------------------------------------------------- */

const memoryCache = new Map<string, { expires: number; value: unknown }>();

function edgeCache(): Cache | null {
  const storage = (
    globalThis as unknown as { caches?: CacheStorage & { default?: Cache } }
  ).caches;
  return storage?.default ?? null;
}

function cacheRequest(key: string): Request {
  const url = key.startsWith("http")
    ? key
    : `https://idora-cache.internal/${key}`;
  return new Request(url);
}

async function cacheRead<T>(key: string): Promise<T | null> {
  const memory = memoryCache.get(key);
  if (memory && memory.expires > Date.now()) return memory.value as T;

  const cache = edgeCache();
  if (!cache) return null;

  try {
    const response = await cache.match(cacheRequest(key));
    if (!response) return null;
    const value = (await response.json()) as T;
    memoryCache.set(key, { expires: Date.now() + CACHE_TTL, value });
    return value;
  } catch {
    return null;
  }
}

async function cacheWrite(key: string, value: unknown): Promise<void> {
  memoryCache.set(key, { expires: Date.now() + CACHE_TTL, value });

  const cache = edgeCache();
  if (!cache) return;

  try {
    await cache.put(
      cacheRequest(key),
      new Response(JSON.stringify(value), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": `public, max-age=${Math.floor(CACHE_TTL / 1000)}`,
        },
      }),
    );
  } catch {
    // Cache API indisponível (Node local ou resposta não cacheável).
  }
}

/* ---------------------------------------------------------------- */
/* HTTP                                                              */
/* ---------------------------------------------------------------- */

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function request(
  url: string,
  init?: RequestInit,
  attempt = 0,
  retries = REQUEST_EXPECTED,
): Promise<Response> {
  let response: Response | null = null;
  let networkError: Error | null = null;

  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      headers: {
        accept: "application/json",
        "user-agent": USER_AGENT,
        ...(init?.headers ?? {}),
      },
    });
  } catch (error) {
    networkError = error as Error;
  }

  const retryableStatus =
    response !== null &&
    (response.status === 429 || response.status === 408 || response.status >= 500);

  if ((networkError !== null || retryableStatus) && attempt < retries) {
    const retryAfter = Number(response?.headers.get("retry-after"));
    const backoff = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
    const serverWait =
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 0;
    // Mantém o total de espera abaixo do limite de 30s da Function.
    const wait = Math.min(Math.max(backoff, serverWait), 8_000) + Math.random() * 200;

    await sleep(wait);
    return request(url, init, attempt + 1, retries);
  }

  if (networkError !== null) {
    throw new UpstreamError(
      `Não foi possível falar com a API do Roblox (${networkError.message})`,
      0,
      true,
    );
  }

  return response as Response;
}

async function fetchJson<T>(
  url: string,
  init?: RequestInit,
  retries = REQUEST_EXPECTED,
): Promise<T> {
  const method = init?.method ?? "GET";

  if (method === "GET") {
    const cached = await cacheRead<T>(url);
    if (cached !== null) return cached;
  }

  const response = await request(url, init, 0, retries);

  if (!response.ok) {
    throw new UpstreamError(
      `A API do Roblox respondeu ${response.status}`,
      response.status,
    );
  }

  const json = (await response.json()) as T;

  if (method === "GET") await cacheWrite(url, json);

  return json;
}

/* ---------------------------------------------------------------- */
/* Dados do usuário                                                  */
/* ---------------------------------------------------------------- */

interface RobloxUserDetail {
  id: number;
  name: string;
  displayName?: string;
  hasVerifiedBadge?: boolean;
  isBanned?: boolean;
  created?: string;
  description?: string | null;
}

interface CachedName {
  id: number;
  name: string;
  displayName?: string;
}

function toUser(data: {
  id: number;
  name: string;
  displayName?: string;
  hasVerifiedBadge?: boolean;
  created?: string;
  description?: string | null;
  stats?: RobloxUser["stats"];
}): RobloxUser {
  return {
    id: data.id,
    name: data.name,
    displayName: data.displayName || data.name,
    verified: Boolean(data.hasVerifiedBadge),
    created: data.created ?? null,
    description: data.description || null,
    avatar: null,
    profileUrl: `https://www.roblox.com/users/${data.id}/profile`,
    ...(data.stats ? { stats: data.stats } : {}),
  };
}

function errorCode(error: unknown): LookupErrorCode {
  if (error instanceof UpstreamError) {
    if (error.status === 429) return "rate_limited";
    if (error.network || error.status === 0) return "network";
  }
  return "upstream";
}

function errorResult(query: string, code: LookupErrorCode): LookupResult {
  return {
    query,
    status: "error",
    code,
    error: lookupErrorMessage(code),
  };
}

/** Aceita uma lista "crua" e devolve termos limpos, únicos e limitados. */
export function normalizeTerms(input: unknown[]): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];

  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const term = raw.trim().replace(/^@+/, "").slice(0, 50);
    if (!term) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
    if (terms.length >= MAX_TERMS) break;
  }

  return terms;
}

const isNumericId = (term: string) => /^\d{1,15}$/.test(term);

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await fn(items[index]);
      }
    },
  );

  await Promise.all(workers);
  return results;
}

let detailBudget = DETAIL_LIMIT;
let detailResetAt = 0;

/** Reserva até `count` consultas de data dentro da janela de 60s. */
function takeDetailBudget(count: number): number {
  const now = Date.now();
  if (now >= detailResetAt) {
    detailBudget = DETAIL_LIMIT;
    detailResetAt = now + DETAIL_WINDOW;
  }

  const granted = Math.min(count, Math.max(0, detailBudget));
  detailBudget -= granted;
  return granted;
}

async function fetchUserDetail(
  id: number,
  retries = 0,
): Promise<RobloxUserDetail> {
  try {
    return await fetchJson<RobloxUserDetail>(
      `${USERS_API}/v1/users/${id}`,
      undefined,
      retries,
    );
  } catch (error) {
    const canFallback =
      error instanceof UpstreamError &&
      (error.status === 429 || error.network);

    if (!canFallback) throw error;

    // O roproxy usa outra saída de rede e devolve o mesmo `created`.
    return fetchJson<RobloxUserDetail>(
      `${USERS_PROXY}/v1/users/${id}`,
      undefined,
      0,
    );
  }
}

/**
 * O endpoint em lote aceita até 200 IDs e devolve created/description de uma
 * vez. É ele que evita as 50 chamadas GET (limite de 30/min) que causavam 429.
 */
async function fetchUsersBatch(
  ids: number[],
): Promise<Map<number, RobloxUserDetail>> {
  const found = new Map<number, RobloxUserDetail>();

  for (const group of chunk(ids, BATCH_LIMIT)) {
    try {
      const payload = await fetchJson<{ data?: RobloxUserDetail[] }>(
        `${USERS_API}/v1/users`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userIds: group, excludeBannedUsers: false }),
        },
        REQUEST_EXPECTED,
      );

      for (const detail of payload.data ?? []) {
        if (typeof detail?.id === "number") found.set(detail.id, detail);
      }
    } catch (error) {
      // Se o lote não existir no ambiente, cai para o GET individual — mas
      // nunca em cima de 429: aí o certo é devolver erro, não insistir.
      if (
        error instanceof UpstreamError &&
        (error.status === 404 || error.status === 405)
      ) {
        await mapLimit(group, 3, async (id) => {
          try {
            found.set(id, await fetchUserDetail(id, 1));
          } catch (detailError) {
            if (detailError instanceof UpstreamError && detailError.status === 404) {
              return;
            }
            throw detailError;
          }
        });
        continue;
      }

      throw error;
    }
  }

  return found;
}

async function resolveNames(names: string[]): Promise<{
  mapping: Map<string, CachedName>;
  error: LookupErrorCode | null;
}> {
  const mapping = new Map<string, CachedName>();
  if (names.length === 0) return { mapping, error: null };

  try {
    for (const group of chunk(names, 50)) {
      const payload = await fetchJson<{
        data?: Array<{
          requestedUsername?: string;
          id: number;
          name: string;
          displayName?: string;
        }>;
      }>(`${USERS_API}/v1/usernames/users`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ usernames: group, excludeBannedUsers: false }),
      });

      const byRequested = new Map<string, CachedName>();
      for (const entry of payload.data ?? []) {
        byRequested.set(
          String(entry.requestedUsername ?? entry.name).toLowerCase(),
          { id: entry.id, name: entry.name, displayName: entry.displayName },
        );
      }

      for (const term of group) {
        const match = byRequested.get(term.toLowerCase());
        if (!match) continue;
        mapping.set(term.toLowerCase(), match);
        await cacheWrite(`name/${term.toLowerCase()}`, match);
      }
    }
  } catch (error) {
    return { mapping, error: errorCode(error) };
  }

  return { mapping, error: null };
}

async function enrichThumbs(users: Map<number, RobloxUser>): Promise<void> {
  const missing = [...users.values()]
    .filter((user) => !user.avatar)
    .map((user) => user.id);
  if (missing.length === 0) return;

  for (const group of chunk(missing, 100)) {
    try {
      const thumbs = await fetchJson<{
        data?: Array<{ targetId: number; state: string; imageUrl: string }>;
      }>(
        `${THUMBS_API}/v1/users/avatar-headshot?userIds=${group.join(",")}&size=150x150&format=Png&isCircular=false`,
      );

      for (const thumb of thumbs.data ?? []) {
        if (thumb.state !== "Completed" || !thumb.imageUrl) continue;
        const current = users.get(thumb.targetId);
        if (current && !current.avatar) {
          users.set(thumb.targetId, { ...current, avatar: thumb.imageUrl });
        }
      }
    } catch {
      // Avatar é enfeite: o card cai nas iniciais.
    }
  }
}

async function lookupLive(terms: string[]): Promise<LookupResult[]> {
  const users = new Map<number, RobloxUser>();
  const nameToId = new Map<string, number>();
  const errors = new Map<number, LookupErrorCode>();
  let nameError: LookupErrorCode | null = null;

  const nameTerms = terms.filter((term) => !isNumericId(term));
  const idTerms = terms.filter(isNumericId).map(Number);
  const queryableNames = nameTerms.filter((term) => term.length >= 3);

  // 1. Cache de nomes já resolvidos (10 min).
  await mapLimit(queryableNames, 8, async (term) => {
    const cached = await cacheRead<CachedName>(`name/${term.toLowerCase()}`);
    if (cached && typeof cached.id === "number" && cached.name) {
      nameToId.set(term.toLowerCase(), cached.id);
    }
  });

  const unresolvedNames = queryableNames.filter(
    (term) => !nameToId.has(term.toLowerCase()),
  );

  if (unresolvedNames.length > 0) {
    const resolved = await resolveNames(unresolvedNames);
    nameError = resolved.error;
    for (const [key, match] of resolved.mapping) {
      nameToId.set(key, match.id);
    }
  }

  // 2. IDs candidatos: termos numéricos + nomes resolvidos.
  const candidates = new Set<number>(idTerms);
  for (const term of nameTerms) {
    const id = nameToId.get(term.toLowerCase());
    if (id) candidates.add(id);
  }

  // 3. Cache de perfis completos (10 min) — evita nova chamada na repetição.
  await mapLimit([...candidates], 8, async (id) => {
    const cached = await cacheRead<RobloxUser>(`user/${id}`);
    if (cached && typeof cached.id === "number") {
      users.set(id, { ...cached, stats: null });
    }
  });

  // Datas já recuperadas em uma passada anterior (cache de 10 min).
  await mapLimit([...users.values()], 8, async (user) => {
    if (user.created) return;
    const cached = await cacheRead<{ created: string | null }>(`detail/${user.id}`);
    if (cached?.created) {
      const updated = { ...user, created: cached.created };
      users.set(user.id, updated);
      await cacheWrite(`user/${user.id}`, updated);
    }
  });

  const needDetails = [...candidates].filter((id) => !users.has(id));

  if (needDetails.length > 0) {
    try {
      const details = await fetchUsersBatch(needDetails);
      for (const [id, detail] of details) {
        users.set(id, toUser(detail));
      }
      // O lote devolve só quem existe; ausência aqui é conta inexistente.
    } catch (error) {
      const code = errorCode(error);
      for (const id of needDetails) errors.set(id, code);
    }
  }

  await enrichThumbs(users);

  // O perfil básico fica 10 min no cache mesmo sem `created`; a data é
  // completada pelo cache de detalhes. Assim a busca repetida não refaz o
  // POST em lote nem o GET de avatar.
  await mapLimit([...users.values()], 10, (user) =>
    cacheWrite(`user/${user.id}`, user),
  );

  // 4. Monta os resultados. 429 nunca vira "não encontrado".
  return terms.map((query): LookupResult => {
    if (isNumericId(query)) {
      const id = Number(query);
      const user = users.get(id);
      if (user) return { query, status: "found", user };
      const code = errors.get(id);
      if (code) return errorResult(query, code);
      return { query, status: "not_found" };
    }

    const id = nameToId.get(query.toLowerCase());
    if (id) {
      const user = users.get(id);
      if (user) return { query, status: "found", user };
      const code = errors.get(id);
      if (code) return errorResult(query, code);
      return { query, status: "not_found" };
    }

    if (nameError) return errorResult(query, nameError);
    return { query, status: "not_found" };
  });
}

interface AboutResponse {
  components?: { About?: { description?: string | null } };
  About?: { description?: string | null };
}

/**
 * A descrição de outra conta saiu do `GET /v1/users/{id}` em 08/2026. O
 * profile-platform-api ainda entrega o componente About publicamente.
 */
async function fetchAbout(
  id: number,
): Promise<{ ok: boolean; description: string | null }> {
  const payload = JSON.stringify({
    profileId: String(id),
    profileType: "User",
    components: [{ component: "About" }],
    includeComponentOrdering: true,
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const data = await fetchJson<AboutResponse>(
        PROFILE_API,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: payload,
        },
        0,
      );
      const description =
        data.components?.About?.description ?? data.About?.description ?? null;
      const clean = typeof description === "string" ? description.trim() : "";
      return { ok: true, description: clean || null };
    } catch (error) {
      const retryable =
        error instanceof UpstreamError &&
        (error.status === 400 ||
          error.status === 429 ||
          error.status >= 500 ||
          error.network);
      if (attempt === 0 && retryable) {
        await sleep(2_000);
        continue;
      }
      return { ok: false, description: null };
    }
  }

  return { ok: false, description: null };
}

/**
 * Bios em segundo plano. O card já aparece com nome/ID/data; a descrição
 * chega logo depois e só é exibida quando existe.
 */
export async function lookupBios(ids: number[]): Promise<Record<number, string>> {
  const unique = [...new Set(ids)]
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, 4);
  const bios: Record<number, string> = {};

  await mapLimit(unique, 2, async (id) => {
    const cached = await cacheRead<{ description: string | null }>(`bio/${id}`);
    if (cached) {
      if (cached.description) bios[id] = cached.description;
      return;
    }

    const result = await fetchAbout(id);
    if (!result.ok) return;

    // Também guarda "sem bio" para não repetir a chamada a cada busca.
    await cacheWrite(`bio/${id}`, { description: result.description });
    if (result.description) bios[id] = result.description;
  });

  return bios;
}

async function fetchCount(url: string): Promise<number | null> {
  try {
    const data = await fetchJson<{ count?: number }>(url, undefined, 0);
    return typeof data.count === "number" && Number.isFinite(data.count)
      ? data.count
      : null;
  } catch {
    return null;
  }
}

async function fetchGroupCount(id: number): Promise<number | null> {
  try {
    const data = await fetchJson<{ data?: unknown[] }>(
      `${GROUPS_API}/v2/users/${id}/groups/roles`,
      undefined,
      0,
    );
    return Array.isArray(data.data) ? data.data.length : null;
  } catch {
    return null;
  }
}

/**
 * Datas de criação em segundo plano. O lote de usuários não devolve `created`
 * e o GET individual tem limite de 30/min: reservamos até 30 por janela e
 * devolvemos `remaining` + `retryAfterMs` para o cliente continuar depois.
 */
export async function lookupDetails(ids: number[]): Promise<{
  details: Record<number, { created: string }>;
  remaining: number[];
  retryAfterMs: number;
}> {
  const unique = [...new Set(ids)]
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, 50);

  const details: Record<number, { created: string }> = {};
  const resolved = new Set<number>();

  // 1. Cache de detalhes (10 min) — repetição não gasta a cota.
  await mapLimit(unique, 8, async (id) => {
    const cached = await cacheRead<{ created: string | null }>(`detail/${id}`);
    if (!cached) return;
    resolved.add(id);
    if (cached.created) details[id] = { created: cached.created };
  });

  const missing = unique.filter((id) => !resolved.has(id));
  const granted = takeDetailBudget(missing.length);
  const batch = missing.slice(0, granted);
  const notGranted = missing.slice(granted);
  let rateLimited = false;
  let retryAfterMs = notGranted.length > 0 ? Math.max(0, detailResetAt - Date.now()) : 0;

  // Uma por vez, com 250ms de intervalo: o Roblox também limita rajadas.
  // 30 GETs normais levam ~8s; o prazo evita estourar a Function se a rede
  // travar e cada GET gastar os 6s de timeout.
  const startedAt = Date.now();
  const deadline = startedAt + 18_000;
  let fetched = 0;
  for (const id of batch) {
    if (rateLimited) break;
    if (fetched > 0) {
      if (Date.now() >= deadline) break;
      await sleep(250);
    }
    fetched += 1;

    try {
      const detail = await fetchUserDetail(id, 0);
      resolved.add(id);
      if (detail.created) {
        details[id] = { created: detail.created };
        await cacheWrite(`detail/${id}`, { created: detail.created });
      } else {
        await cacheWrite(`detail/${id}`, { created: null });
      }
    } catch (error) {
      if (error instanceof UpstreamError && error.status === 404) {
        resolved.add(id);
        await cacheWrite(`detail/${id}`, { created: null });
        continue;
      }

      if (error instanceof UpstreamError && error.status === 429) {
        rateLimited = true;
        detailBudget = 0;
        detailResetAt = Date.now() + DETAIL_WINDOW;
        retryAfterMs = DETAIL_WINDOW;
        break;
      }

      // Erro transitório: fica em `remaining` para a próxima passada.
    }
  }

  const remaining = unique.filter(
    (id) => !resolved.has(id) && !details[id],
  );

  return {
    details,
    remaining,
    retryAfterMs: remaining.length > 0 ? retryAfterMs : 0,
  };
}

/**
 * Amigos, seguidores, seguindo e grupos. Cada conta custa quatro chamadas
 * públicas; o cliente pede isso em segundo plano, em lotes de 8.
 */
export async function lookupStats(
  ids: number[],
): Promise<Record<number, RobloxUserStats>> {
  const unique = [...new Set(ids)]
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, STATS_MAX_IDS);
  const stats: Record<number, RobloxUserStats> = {};

  await mapLimit(unique, 1, async (id) => {
    const [friends, followers, following, groups] = await Promise.all([
      fetchCount(`${FRIENDS_API}/v1/users/${id}/friends/count`),
      fetchCount(`${FRIENDS_API}/v1/users/${id}/followers/count`),
      fetchCount(`${FRIENDS_API}/v1/users/${id}/followings/count`),
      fetchGroupCount(id),
    ]);

    if (
      friends === null &&
      followers === null &&
      following === null &&
      groups === null
    ) {
      return;
    }

    stats[id] = { friends, followers, following, groups };
  });

  return stats;
}

function dedupeFound(results: LookupResult[]): LookupResult[] {
  const seen = new Set<number>();
  return results.filter((result) => {
    if (result.status !== "found" || !result.user) return true;
    if (seen.has(result.user.id)) return false;
    seen.add(result.user.id);
    return true;
  });
}

export async function lookupTerms(rawTerms: unknown[]): Promise<LookupResponse> {
  const startedAt = Date.now();
  const terms = normalizeTerms(rawTerms);

  if (terms.length === 0) {
    return { mode: "live", results: [], tookMs: 0 };
  }

  try {
    const results = dedupeFound(await lookupLive(terms));
    return {
      mode: "live",
      results,
      tookMs: Date.now() - startedAt,
    };
  } catch (error) {
    const code = errorCode(error);

    // `process` só existe no Node e nos runtimes com nodejs_compat:
    // no Cloudflare Pages (workerd puro) lemos a flag com segurança.
    const env = typeof process !== "undefined" ? process.env : undefined;
    const demoAllowed =
      code === "network" &&
      (env?.NODE_ENV === "development" || env?.ALLOW_DEMO_FALLBACK === "1");

    if (demoAllowed) {
      return { ...demoLookup(terms), tookMs: Date.now() - startedAt };
    }

    return {
      mode: "live",
      results: terms.map((query) => errorResult(query, code)),
      tookMs: Date.now() - startedAt,
    };
  }
}
