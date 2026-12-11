import { demoLookup } from "./demo";
import type { LookupResponse, LookupResult, RobloxUser } from "./types";

const USERS_API = "https://users.roblox.com";
const THUMBS_API = "https://thumbnails.roblox.com";
const FRIENDS_API = "https://friends.roblox.com";
const GROUPS_API = "https://groups.roblox.com";

const USER_AGENT =
  "roblox-id-finder/2.0 (+https://github.com/ssj4bgohan/roblox-id-finder)";
const CACHE_TTL = 10 * 60 * 1000;
const MAX_TERMS = 50;
const REQUEST_TIMEOUT = 8_000;
const REQUEST_RETRIES = 3;
/**
 * Estatísticas sociais custam 4 chamadas por conta. Limitamos para não
 * estourar o orçamento de subrequests nem o rate limit do Roblox.
 */
const STATS_MAX_USERS = 8;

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

const cache = new Map<string, { expires: number; value: unknown }>();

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
  retries = REQUEST_RETRIES,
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
    // 429 costuma vir com Retry-After; respeitamos o servidor para não piorar
    // o rate limit (é o que fazia a data sumir em lotes grandes).
    const retryAfter = Number(response?.headers.get("retry-after"));
    const wait =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 4_000)
        : Math.min(500 * 2 ** attempt, 4_000) + Math.random() * 150;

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
  retries = REQUEST_RETRIES,
): Promise<T> {
  const method = init?.method ?? "GET";
  const cacheKey = `${method}:${url}`;

  if (method === "GET") {
    const hit = cache.get(cacheKey);
    if (hit && hit.expires > Date.now()) return hit.value as T;
  }

  const response = await request(url, init, 0, retries);

  if (!response.ok) {
    throw new UpstreamError(
      `A API do Roblox respondeu ${response.status}`,
      response.status,
    );
  }

  const json = (await response.json()) as T;

  if (method === "GET") {
    cache.set(cacheKey, { expires: Date.now() + CACHE_TTL, value: json });
  }

  return json;
}

interface RobloxUserDetail {
  id: number;
  name: string;
  displayName?: string;
  hasVerifiedBadge?: boolean;
  created?: string;
  description?: string;
}

function toUser(data: {
  id: number;
  name: string;
  displayName?: string;
  hasVerifiedBadge?: boolean;
  created?: string;
  description?: string;
  stats?: RobloxUser["stats"];
}): RobloxUser {
  return {
    id: data.id,
    name: data.name,
    displayName: data.displayName || data.name,
    verified: Boolean(data.hasVerifiedBadge),
    created: data.created ?? null,
    description: data.description ?? null,
    avatar: null,
    profileUrl: `https://www.roblox.com/users/${data.id}/profile`,
    ...(data.stats ? { stats: data.stats } : {}),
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

async function fetchUserDetail(
  id: number,
  retries = 2,
): Promise<RobloxUserDetail> {
  return fetchJson<RobloxUserDetail>(
    `${USERS_API}/v1/users/${id}`,
    undefined,
    retries,
  );
}

function mergeDetail(
  users: Map<number, RobloxUser>,
  id: number,
  detail: RobloxUserDetail,
): void {
  const current = users.get(id);
  if (!current) return;

  users.set(id, {
    ...current,
    ...toUser(detail),
    avatar: current.avatar ?? null,
    stats: current.stats ?? null,
  });
}

/**
 * Busca a data de criação das contas que vieram só com nome/ID.
 *
 * Uma única tentativa (como antes) deixava "data desconhecida" quando o
 * Roblox aplicava rate limit em lotes grandes. Agora são duas passadas: a
 * segunda é mais lenta, com mais tentativas, e só desiste depois de esgotar.
 */
async function enrichCreated(users: Map<number, RobloxUser>): Promise<void> {
  const pending = [...users.keys()].filter((id) => !users.get(id)?.created);
  if (pending.length === 0) return;

  const firstPass = await mapLimit(pending, 5, async (id) => {
    try {
      const detail = await fetchUserDetail(id, 2);
      mergeDetail(users, id, detail);
    } catch {
      // segue para a segunda passada
    }
    return Boolean(users.get(id)?.created);
  });

  const stillMissing = pending.filter((_, index) => !firstPass[index]);
  if (stillMissing.length === 0) return;

  await sleep(900);

  await mapLimit(stillMissing, 2, async (id) => {
    try {
      const detail = await fetchUserDetail(id, 3);
      mergeDetail(users, id, detail);
    } catch {
      // A conta continua válida; a interface mostra "data não informada".
    }
  });
}

async function fetchCount(url: string): Promise<number | null> {
  try {
    // Sem retry: estatística é extra e não pode consumir o orçamento de
    // subrequests que a data de criação precisa.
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
 * Amigos, seguidores, seguindo e grupos. São quatro endpoints por conta;
 * em lotes grandes ficariam caros e aumentariam o rate limit, então a busca
 * prioriza os dados essenciais e enriquece só buscas curtas.
 */
async function enrichStats(users: Map<number, RobloxUser>): Promise<void> {
  if (users.size === 0 || users.size > STATS_MAX_USERS) return;

  // 1 conta por vez: cada uma dispara 4 requisições em paralelo e o
  // Cloudflare limita a 6 conexões de saída simultâneas por invocação.
  await mapLimit([...users.keys()], 1, async (id) => {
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

    const current = users.get(id);
    if (!current) return;

    users.set(id, {
      ...current,
      stats: { friends, followers, following, groups },
    });
  });
}

async function lookupLive(terms: string[]): Promise<LookupResult[]> {
  const users = new Map<number, RobloxUser>();
  const nameToId = new Map<string, number>();
  const missingIds = new Set<number>();
  const errorIds = new Set<number>();

  const nameTerms = terms.filter((term) => !isNumericId(term));
  const idTerms = terms.filter(isNumericId).map(Number);

  // Nomes com menos de 3 caracteres não existem no Roblox — nem chamamos a API.
  const queryableNames = nameTerms.filter((term) => term.length >= 3);

  for (const group of chunk(queryableNames, 50)) {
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

    const byRequested = new Map<
      string,
      { id: number; name: string; displayName?: string }
    >();

    for (const entry of payload.data ?? []) {
      byRequested.set(
        String(entry.requestedUsername ?? entry.name).toLowerCase(),
        entry,
      );
    }

    for (const term of group) {
      const match = byRequested.get(term.toLowerCase());
      if (match) {
        nameToId.set(term.toLowerCase(), match.id);
        users.set(match.id, toUser(match));
      }
    }
  }

  await mapLimit(idTerms, 5, async (id) => {
    try {
      const data = await fetchUserDetail(id, 2);
      users.set(data.id, toUser(data));
    } catch (error) {
      if (error instanceof UpstreamError && error.status === 404) {
        missingIds.add(id);
        return;
      }
      errorIds.add(id);
    }
  });

  const ids = [...users.keys()];

  await enrichCreated(users);

  for (const group of chunk(ids, 100)) {
    const thumbs = await fetchJson<{
      data?: Array<{ targetId: number; state: string; imageUrl: string }>;
    }>(
      `${THUMBS_API}/v1/users/avatar-headshot?userIds=${group.join(",")}&size=150x150&format=Png&isCircular=false`,
    ).catch(() => ({ data: [] }));

    for (const thumb of thumbs.data ?? []) {
      if (thumb.state !== "Completed" || !thumb.imageUrl) continue;
      const current = users.get(thumb.targetId);
      if (current && !current.avatar) {
        users.set(thumb.targetId, { ...current, avatar: thumb.imageUrl });
      }
    }
  }

  await enrichStats(users);

  return terms.map((query): LookupResult => {
    if (isNumericId(query)) {
      const id = Number(query);
      const user = users.get(id);
      if (user) return { query, status: "found", user };
      if (errorIds.has(id)) {
        return {
          query,
          status: "error",
          error: "Não foi possível consultar este ID agora. Tente de novo.",
        };
      }
      if (missingIds.has(id)) return { query, status: "not_found" };
      return { query, status: "not_found" };
    }

    const id = nameToId.get(query.toLowerCase());
    const user = id ? users.get(id) : undefined;
    if (user) return { query, status: "found", user };
    return { query, status: "not_found" };
  });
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
    if (error instanceof UpstreamError && error.network) {
      // `process` só existe no Node e nos runtimes com nodejs_compat:
      // no Cloudflare Pages (workerd puro) lemos a flag com segurança.
      const env =
        typeof process !== "undefined" ? process.env : undefined;
      const demoAllowed =
        env?.NODE_ENV === "development" || env?.ALLOW_DEMO_FALLBACK === "1";

      if (demoAllowed) {
        return { ...demoLookup(terms), tookMs: Date.now() - startedAt };
      }

      return {
        mode: "live",
        results: terms.map((query) => ({
          query,
          status: "error",
          error:
            "Não conseguimos falar com a API do Roblox agora. Tente novamente em alguns instantes.",
        })),
        tookMs: Date.now() - startedAt,
      };
    }

    const reason =
      error instanceof UpstreamError
        ? error.message
        : "A API do Roblox não respondeu.";

    return {
      mode: "live",
      results: terms.map((query) => ({
        query,
        status: "error",
        error: reason,
      })),
      tookMs: Date.now() - startedAt,
    };
  }
}
