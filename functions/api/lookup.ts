import { handleLookup } from "../../lib/lookup-api";

/**
 * Cloudflare Pages Function — atende `/api/lookup`.
 *
 * O site é exportado como HTML estático (`out/`), então a busca precisa
 * desta Function: ela roda no runtime do Cloudflare e fala com a API do
 * Roblox no servidor (sem CORS no navegador).
 */

interface PagesContext {
  request: Request;
  next: () => Promise<Response>;
  env: Record<string, unknown>;
}

export const onRequest = async (context: PagesContext): Promise<Response> =>
  handleLookup(context.request);
