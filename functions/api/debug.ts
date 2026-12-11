export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const ids = (url.searchParams.get("ids") ?? "156,261").split(",").map(Number);
  const out: Record<string, unknown> = {};

  try {
    const batch = await fetch("https://users.roblox.com/v1/users", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "idora-debug/1" },
      body: JSON.stringify({ userIds: ids, excludeBannedUsers: false }),
    });
    out.batchStatus = batch.status;
    out.batch = await batch.json();
  } catch (error) {
    out.batchError = String(error);
  }

  try {
    const single = await fetch(`https://users.roblox.com/v1/users/${ids[0]}`, {
      headers: { "user-agent": "idora-debug/1" },
    });
    out.singleStatus = single.status;
    out.single = await single.json();
  } catch (error) {
    out.singleError = String(error);
  }

  try {
    const about = await fetch("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "idora-debug/1" },
      body: JSON.stringify({
        profileId: String(ids[0]),
        profileType: "User",
        components: [{ component: "About" }],
        includeComponentOrdering: true,
      }),
    });
    out.aboutStatus = about.status;
    out.about = await about.json();
  } catch (error) {
    out.aboutError = String(error);
  }

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
