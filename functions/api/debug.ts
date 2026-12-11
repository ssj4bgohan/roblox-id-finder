const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function matches(text: string, regex: RegExp): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(regex)) {
    out.push(match[1] ?? match[0]);
    if (out.length >= 5) break;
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
      descriptionJson: matches(text, /"description"\s*:\s*"([^"]{0,600})"/g),
      createdJson: matches(text, /"created"\s*:\s*"([^"]+)"/g),
      joinDateJson: matches(text, /"joinDate"\s*:\s*"([^"]+)"/g),
      memberSinceJson: matches(text, /"memberSince"\s*:\s*"([^"]+)"/g),
      accountCreatedJson: matches(text, /"accountCreated"\s*:\s*"([^"]+)"/g),
      metaDescription: matches(text, /<meta[^>]+(?:name|property)="(?:description|og:description)"[^>]*>/gi),
      joinedText: matches(text, /joined[^<]{0,120}/gi),
      bioClass: matches(text, /profile-about[^<]{0,300}/gi),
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
    const data = (await response.json()) as Record<string, unknown>;
    const components = (data.components ?? {}) as Record<string, unknown>;
    out.profilePlatform = {
      status: response.status,
      componentKeys: Object.keys(components),
      about: components.About ?? null,
      statistics: components.Statistics ?? null,
      ordering: data.componentOrdering ?? null,
    };
  } catch (error) {
    out.profilePlatformError = String(error);
  }

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
