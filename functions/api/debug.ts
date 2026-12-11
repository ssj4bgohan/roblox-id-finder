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

  // Cookie completo da página de perfil.
  let cookie = "";
  try {
    const profilePage = await fetch(`https://www.roblox.com/users/${id}/profile`, {
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
    });
    cookie = cookieFrom(profilePage);
    out.profileCookieNames = cookie.split("; ").map((part) => part.split("=")[0]);
  } catch (error) {
    out.profileCookieError = String(error);
  }

  const components = [
    { component: "UserProfileHeader" },
    { component: "About" },
    { component: "Statistics" },
    { component: "Communities" },
    { component: "CurrentlyWearing" },
    { component: "RobloxBadges" },
    { component: "PlayerBadges" },
    { component: "Friends" },
  ];

  for (const [label, extraHeaders] of [
    ["withCookie", cookie ? { cookie, origin: "https://www.roblox.com", referer: `https://www.roblox.com/users/${id}/profile` } : {}],
    ["noCookie", {}],
  ] as const) {
    try {
      const response = await fetch("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": UA, ...extraHeaders },
        body: JSON.stringify({
          profileId: String(id),
          profileType: "User",
          components,
          includeComponentOrdering: true,
        }),
      });
      const data = (await response.json()) as Record<string, unknown>;
      const comps = (data.components ?? {}) as Record<string, unknown>;
      out[label] = {
        status: response.status,
        keys: Object.keys(comps),
        about: comps.About ?? null,
        statistics: comps.Statistics ?? null,
      };
    } catch (error) {
      out[label] = { error: String(error) };
    }
  }

  try {
    const response = await fetch(`https://apis.roblox.com/cloud/v2/users/${id}`, {
      headers: { "user-agent": UA, accept: "application/json" },
    });
    out.cloud = { status: response.status, body: (await response.text()).slice(0, 1200) };
  } catch (error) {
    out.cloud = { error: String(error) };
  }

  try {
    const response = await fetch(`https://users.roblox.com/v1/description?userId=${id}`, {
      headers: { "user-agent": UA, accept: "application/json", ...(cookie ? { cookie } : {}) },
    });
    out.description = { status: response.status, body: (await response.text()).slice(0, 600) };
  } catch (error) {
    out.description = { error: String(error) };
  }

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
