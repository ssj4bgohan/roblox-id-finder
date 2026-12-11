import { handleStats } from "@/lib/stats-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Route handler do Next.js para os números públicos da conta. */
export const GET = handleStats;
