const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function cookieFrom(response: Response): string {
  const raw = response.headers.get("set-cookie") ?? "";
  return raw
    .split(/,(?=\s*[^;=]+=)/)
    .map((part) => part.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const id = Number(url.searchParams.get("ids")?.split(",")[0] ?? "156");
  const out: Record<string, unknown> = { id };

  // 1. Cookie de visitante da home + profile-platform com esse cookie.
  try {
    const home = await fetch("https://www.roblox.com/", {
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
    });
    const cookie = cookieFrom(home);
    out.cookieNames = cookie.split("; ").map((part) => part.split("=")[0]);
    out.homeStatus = home.status;

    const profile = await fetch("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": UA,
        origin: "https://www.roblox.com",
        referer: `https://www.roblox.com/users/${id}/profile`,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify({
        profileId: String(id),
        profileType: "User",
        components: [
          { component: "UserProfileHeader" },
          { component: "About" },
          { component: "Statistics" },
        ],
        includeComponentOrdering: true,
      }),
    });
    const data = (await profile.json()) as Record<string, unknown>;
    const components = (data.components ?? {}) as Record<string, unknown>;
    out.profileWithCookie = {
      status: profile.status,
      keys: Object.keys(components),
      about: components.About ?? null,
      statistics: components.Statistics ?? null,
    };
  } catch (error) {
    out.cookieError = String(error);
  }

  // 2. Limite real do GET individual: 35 chamadas em sequência.
  const statuses: Record<string, number> = {};
  let first429 = -1;
  const started = Date.now();
  for (let index = 0; index < 35; index += 1) {
    try {
      const response = await fetch(`https://users.roblox.com/v1/users/${1000000000 + index}`, {
        headers: { "user-agent": UA, accept: "application/json" },
      });
      statuses[response.status] = (statuses[response.status] ?? 0) + 1;
      if (response.status === 429 && first429 < 0) first429 = index;
    } catch {
      statuses.error = (statuses.error ?? 0) + 1;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  out.getLoop = { statuses, first429, ms: Date.now() - started };

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
