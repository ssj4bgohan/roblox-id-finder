const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const ids = (url.searchParams.get("ids") ?? "1,156,261").split(",").map(Number);
  const out: Record<string, unknown> = { ids };

  for (const id of ids) {
    try {
      const response = await fetch("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": UA },
        body: JSON.stringify({
          profileId: String(id),
          profileType: "User",
          components: [
            { component: "UserProfileHeader" },
            { component: "About" },
            { component: "Statistics" },
            { component: "Communities" },
          ],
          includeComponentOrdering: true,
        }),
      });
      const data = (await response.json()) as Record<string, unknown>;
      const comps = (data.components ?? {}) as Record<string, unknown>;
      out[String(id)] = {
        status: response.status,
        keys: Object.keys(comps),
        about: comps.About ?? null,
        statistics: comps.Statistics ?? null,
      };
    } catch (error) {
      out[String(id)] = { error: String(error) };
    }
  }

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
