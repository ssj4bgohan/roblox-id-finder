import { handleDetails } from "@/lib/details-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Route handler do Next.js para as datas de criação. */
export const GET = handleDetails;
