import { handleLookup } from "@/lib/lookup-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Route handler do Next.js (Vercel / Cloudflare Workers via OpenNext).
 * A lógica vive em `lib/lookup-api.ts` e é compartilhada com a Function
 * do Cloudflare Pages (`functions/api/lookup.ts`).
 */
export const GET = handleLookup;
export const POST = handleLookup;
