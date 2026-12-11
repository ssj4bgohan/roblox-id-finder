const agents = {
  google: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  facebook: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  bing: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  discord: "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
};

function matches(text: string, regex: RegExp): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(regex)) {
    out.push((match[1] ?? match[0]).slice(0, 700));
    if (out.length >= 4) break;
  }
  return out;
}

export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const id = Number(url.searchParams.get("ids")?.split(",")[0] ?? "156");
  const out: Record<string, unknown> = { id };

  const variants = [
    ["profile", `https://www.roblox.com/users/${id}/profile`],
    ["profileQuery", `https://www.roblox.com/users/profile?username=builderman`],
    ["profileWebview", `https://www.roblox.com/users/${id}/profile?webview=1`],
  ] as const;

  for (const [agentName, agent] of Object.entries(agents)) {
    for (const [variant, target] of variants) {
      try {
        const response = await fetch(target, {
          headers: { "user-agent": agent, accept: "text/html,application/xhtml+xml" },
          redirect: "follow",
        });
        const text = await response.text();
        out[`${agentName}_${variant}`] = {
          status: response.status,
          length: text.length,
          meta: matches(text, /<meta[^>]+(?:name|property)="(?:description|og:description|og:title)"[^>]*>/gi),
          descriptionJson: matches(text, /"description"\s*:\s*"([^"]{0,700})"/g),
          createdJson: matches(text, /"created(?:At)?"\s*:\s*"([^"]+)"/g),
          joinDateJson: matches(text, /"(?:joinDate|joinedDate|memberSince)"\s*:\s*"([^"]+)"/g),
          aboutJson: matches(text, /"About"\s*:\s*(\{[^}]{0,700}\})/g),
        };
      } catch (error) {
        out[`${agentName}_${variant}`] = { error: String(error) };
      }
    }
  }

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
