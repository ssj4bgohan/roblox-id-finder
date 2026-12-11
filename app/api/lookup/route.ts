import { NextResponse } from "next/server";
import { lookupTerms, normalizeTerms } from "@/lib/roblox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const buckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(request: Request): boolean {
  const ip =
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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("terms") ?? searchParams.get("q") ?? "";

  if (!raw.trim()) {
    return NextResponse.json({
      ok: true,
      service: "roblox-id-finder",
      usage: {
        post: "POST /api/lookup  { terms: string[] }",
        get: "GET  /api/lookup?terms=Roblox,Builderman",
      },
    });
  }

  if (isRateLimited(request)) {
    return NextResponse.json(
      { error: "Muitas buscas em pouco tempo. Aguarde um minuto." },
      { status: 429 },
    );
  }

  const response = await lookupTerms(normalizeTerms(splitInput(raw)));
  return NextResponse.json(response, {
    headers: { "cache-control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (isRateLimited(request)) {
    return NextResponse.json(
      { error: "Muitas buscas em pouco tempo. Aguarde um minuto." },
      { status: 429 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição precisa ser JSON válido." },
      { status: 400 },
    );
  }

  const payload = body as { terms?: unknown; query?: unknown } | null;

  let rawTerms: unknown;

  if (payload && isValidTermInput(payload.terms)) {
    rawTerms = payload.terms;
  } else if (payload && typeof payload.query === "string") {
    rawTerms = [payload.query];
  } else {
    return NextResponse.json(
      {
        error:
          "Envie { terms: [\"nome\", \"123\"] } com até 50 termos, ou { query: \"nome1 nome2\" }.",
      },
      { status: 400 },
    );
  }

  if (Array.isArray(rawTerms) && rawTerms.length > 100) {
    return NextResponse.json(
      { error: "Limite de 50 termos por busca." },
      { status: 400 },
    );
  }

  const response = await lookupTerms(
    normalizeTerms(Array.isArray(rawTerms) ? rawTerms : [rawTerms]),
  );

  return NextResponse.json(response, {
    headers: { "cache-control": "no-store" },
  });
}
