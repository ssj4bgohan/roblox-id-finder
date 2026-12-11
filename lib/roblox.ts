import { demoLookup } from "./demo";
import type { LookupResponse, LookupResult, RobloxUser } from "./types";

const USERS_API = "https://users.roblox.com";
const THUMBS_API = "https://thumbnails.roblox.com";

const USER_AGENT =
  "roblox-id-finder/2.0 (+https://github.com/ssj4bgohan/roblox-id-finder)";
const CACHE_TTL = 10 * 60 * 1000;
const MAX_TERMS = 50;
const REQUEST_TIMEOUT = 8_000;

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
): Promise<Response> {
  let response: Response;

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
    throw new UpstreamError(
      `Não foi possível falar com a API do Roblox (${(error as Error).message})`,
      0,
      true,
    );
  }

  if ((response.status === 429 || response.status >= 500) && attempt < 2) {
    await sleep(450 * (attempt + 1) ** 2);
    return request(url, init, attempt + 1);
  }

  return response;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const method = init?.method ?? "GET";
  const cacheKey = `${method}:${url}`;

  if (method === "GET") {
    const hit = cache.get(cacheKey);
    if (hit && hit.expires > Date.now()) return hit.value as T;
  }

  const response = await request(url, init);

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

function toUser(data: {
  id: number;
  name: string;
  displayName?: string;
  hasVerifiedBadge?: boolean;
  created?: string;
  description?: string;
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

async function lookupLive(terms: string[]): Promise<LookupResult[]> {
  const users = new Map<number, RobloxUser>();
  const nameToId = new Map<string, number>();
  const missingNames = new Set<string>();
  const missingIds = new Set<number>();

  const nameTerms = terms.filter((term) => !isNumericId(term));
  const idTerms = terms.filter(isNumericId).map(Number);

  // Nomes com menos de 3 caracteres não existem no Roblox — nem chamamos a API.
  const queryableNames = nameTerms.filter((term) => term.length >= 3);
  for (const term of nameTerms) {
    if (term.length < 3) missingNames.add(term.toLowerCase());
  }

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
      } else {
        missingNames.add(term.toLowerCase());
      }
    }
  }

  await mapLimit(idTerms, 6, async (id) => {
    try {
      const data = await fetchJson<{
        id: number;
        name: string;
        displayName?: string;
        created?: string;
        description?: string;
      }>(`${USERS_API}/v1/users/${id}`);
      users.set(data.id, toUser(data));
    } catch (error) {
      if (error instanceof UpstreamError && error.status === 404) {
        missingIds.add(id);
        return;
      }
      throw error;
    }
  });

  // Enriquecimento: data de criação (individual) e avatar (em lote).
  const ids = [...users.keys()];

  await mapLimit(
    ids.filter((id) => !users.get(id)?.created),
    7,
    async (id) => {
      try {
        const detail = await fetchJson<{
          id: number;
          name: string;
          displayName?: string;
          hasVerifiedBadge?: boolean;
          created?: string;
          description?: string;
        }>(`${USERS_API}/v1/users/${id}`);

        const current = users.get(id);
        users.set(id, {
          ...(current ?? toUser(detail)),
          ...toUser(detail),
          avatar: current?.avatar ?? null,
        });
      } catch {
        // A data de criação é um extra: a conta continua válida sem ela.
      }
    },
  );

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

  return terms.map((query): LookupResult => {
    if (isNumericId(query)) {
      const id = Number(query);
      const user = users.get(id);
      if (user) return { query, status: "found", user };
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
