import { handleStats } from "../../lib/stats-api";

/** Cloudflare Pages Function — atende `/api/stats`. */
interface PagesContext {
  request: Request;
  next: () => Promise<Response>;
  env: Record<string, unknown>;
}

export const onRequest = async (context: PagesContext): Promise<Response> =>
  handleStats(context.request);
