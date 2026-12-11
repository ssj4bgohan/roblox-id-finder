import { handleBio } from "@/lib/bio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Route handler do Next.js para as bios. */
export const GET = handleBio;
