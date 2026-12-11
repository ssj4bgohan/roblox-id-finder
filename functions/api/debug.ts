const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function snippets(text: string, needles: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const needle of needles) {
    const found: string[] = [];
    let index = text.toLowerCase().indexOf(needle.toLowerCase());
    while (index >= 0 && found.length < 3) {
      found.push(text.slice(Math.max(0, index - 160), index + 260));
      index = text.toLowerCase().indexOf(needle.toLowerCase(), index + needle.length);
    }
    out[needle] = found;
  }
  return out;
}

export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const ids = (url.searchParams.get("ids") ?? "156").split(",").map(Number);
  const id = ids[0];
  const out: Record<string, unknown> = { ids };

  try {
    const response = await fetch(`https://www.roblox.com/users/${id}/profile`, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
    });
    const text = await response.text();
    out.html = {
      status: response.status,
      length: text.length,
      snippets: snippets(text, [
        '"description"',
        '"created"',
        '"joinDate"',
        'memberSince',
        'joinDate',
        'accountCreated',
        'description',
        '<meta name="description"',
      ]),
    };
  } catch (error) {
    out.htmlError = String(error);
  }

  try {
    const response = await fetch(`https://apis.roblox.com/profile-platform-api/v1/profiles/get`, {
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
          { component: "CurrentlyWearing" },
        ],
        includeComponentOrdering: true,
      }),
    });
    out.profilePlatformHeaders = Object.fromEntries(response.headers.entries());
    out.profilePlatformBody = await response.text();
  } catch (error) {
    out.profilePlatformError = String(error);
  }

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
