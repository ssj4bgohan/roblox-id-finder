const UA = "idora-debug/2";
const targets = [
  "https://users.roblox.com/v1/users/156",
  "https://users.roproxy.com/v1/users/156",
  "https://users.rprxy.xyz/v1/users/156",
  "https://api.roblox.com/users/156",
  "https://users.rbx.com/v1/users/156",
  "https://apis.roblox.com/users/v1/users/156",
  "https://users.roblox.com/v1/users/156?x=1",
];

export const onRequest = async (): Promise<Response> => {
  const out: Record<string, unknown> = {};
  for (const target of targets) {
    const started = Date.now();
    try {
      const response = await fetch(target, {
        headers: { "user-agent": UA, accept: "application/json" },
        redirect: "follow",
      });
      out[target] = {
        status: response.status,
        ms: Date.now() - started,
        body: (await response.text()).slice(0, 500),
      };
    } catch (error) {
      out[target] = { error: String(error), ms: Date.now() - started };
    }
  }
  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
