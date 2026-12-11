import { handleBio } from "../../lib/bio-api";

/** Cloudflare Pages Function — atende `/api/bio`. */
interface PagesContext {
  request: Request;
  next: () => Promise<Response>;
  env: Record<string, unknown>;
}

export const onRequest = async (context: PagesContext): Promise<Response> =>
  handleBio(context.request);
