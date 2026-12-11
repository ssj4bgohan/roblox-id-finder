import { lookupTerms, normalizeTerms } from "./roblox";

/**
 * Handler HTTP da busca de IDs, independente de framework.
 *
 * É usado por dois alvos de deploy:
 *  - Next.js (route handler em `app/api/lookup/route.ts`);
 *  - Cloudflare Pages (Function em `functions/api/lookup.ts`).
 *
 * Por isso não importa nada de `next/*`: só Request/Response padrão.
 */

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 120;
const buckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(request: Request): boolean {
  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "anonymous";

  const now = Date.now();
  const bucket = buckets.get(ip);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }

  bucket.count += 1;
  return bucket.count > MAX_REQUESTS;
}

function splitInput(value: string): string[] {
  return value
    .split(/[\s,;|]+/g)
    .map((term) => term.trim())
    .filter(Boolean);
}

function isValidTermInput(terms: unknown): terms is string[] {
  return (
    Array.isArray(terms) &&
    terms.length > 0 &&
    terms.length <= 200 &&
    terms.every((term) => typeof term === "string")
  );
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

const RATE_LIMIT_MESSAGE =
  "Muitas buscas em pouco tempo. Aguarde um minuto.";

async function handleGet(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("terms") ?? searchParams.get("q") ?? "";

  if (!raw.trim()) {
    return json({
      ok: true,
      service: "roblox-id-finder",
      usage: {
        post: "POST /api/lookup  { terms: string[] }",
        get: "GET  /api/lookup?terms=Roblox,Builderman",
      },
    });
  }

  if (isRateLimited(request)) {
    return json({ error: RATE_LIMIT_MESSAGE }, 429);
  }

  const response = await lookupTerms(normalizeTerms(splitInput(raw)));
  return json(response);
}

async function handlePost(request: Request): Promise<Response> {
  if (isRateLimited(request)) {
    return json({ error: RATE_LIMIT_MESSAGE }, 429);
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Corpo da requisição precisa ser JSON válido." }, 400);
  }

  const payload = body as { terms?: unknown; query?: unknown } | null;

  let rawTerms: unknown;

  if (payload && isValidTermInput(payload.terms)) {
    rawTerms = payload.terms;
  } else if (payload && typeof payload.query === "string") {
    rawTerms = [payload.query];
  } else {
    return json(
      {
        error:
          'Envie { terms: ["nome", "123"] } com até 50 termos, ou { query: "nome1 nome2" }.',
      },
      400,
    );
  }

  if (Array.isArray(rawTerms) && rawTerms.length > 100) {
    return json({ error: "Limite de 50 termos por busca." }, 400);
  }

  const response = await lookupTerms(
    normalizeTerms(Array.isArray(rawTerms) ? rawTerms : [rawTerms]),
  );

  return json(response);
}

/** Ponto único de entrada: aceita GET (query string) e POST (JSON). */
export async function handleLookup(request: Request): Promise<Response> {
  switch (request.method.toUpperCase()) {
    case "GET":
    case "HEAD":
      return handleGet(request);
    case "POST":
      return handlePost(request);
    default:
      return json({ error: "Método não suportado. Use GET ou POST." }, 405);
  }
}
