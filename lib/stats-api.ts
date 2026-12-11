import { lookupStats } from "./roblox";

/**
 * Handler HTTP dos números públicos da conta (amigos, seguidores, seguindo
 * e grupos). Fica separado de `/api/lookup` para a busca principal responder
 * rápido e para cada invocação ficar dentro do limite de subrequests.
 */

const MAX_IDS = 20;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function parseIds(raw: string): number[] {
  const seen = new Set<number>();
  const ids: number[] = [];

  for (const token of raw.split(",")) {
    const id = Number(token.trim());
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_IDS) break;
  }

  return ids;
}

export async function handleStats(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return json({ error: "Método não suportado. Use GET." }, 405);
  }

  const { searchParams } = new URL(request.url);
  const ids = parseIds(searchParams.get("ids") ?? "");

  if (ids.length === 0) {
    return json(
      { error: "Informe ids numéricos: /api/stats?ids=156,1" },
      400,
    );
  }

  const startedAt = Date.now();
  const stats = await lookupStats(ids);

  return json({ stats, tookMs: Date.now() - startedAt });
}
