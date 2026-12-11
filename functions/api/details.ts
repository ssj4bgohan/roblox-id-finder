import { handleDetails } from "../../lib/details-api";

/** Cloudflare Pages Function — atende `/api/details`. */
interface PagesContext {
  request: Request;
  next: () => Promise<Response>;
  env: Record<string, unknown>;
}

export const onRequest = async (context: PagesContext): Promise<Response> =>
  handleDetails(context.request);
