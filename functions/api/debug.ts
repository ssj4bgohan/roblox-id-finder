const UA = "idora-debug/1";

async function capture(label: string, run: () => Promise<Response>, out: Record<string, unknown>) {
  try {
    const response = await run();
    const text = await response.text();
    out[label] = { status: response.status, body: text.slice(0, 4000) };
  } catch (error) {
    out[label] = { error: String(error) };
  }
}

export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const ids = (url.searchParams.get("ids") ?? "156").split(",").map(Number);
  const id = ids[0];
  const out: Record<string, unknown> = { ids };

  await capture("getProfilesWide", () =>
    fetch("https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": UA },
      body: JSON.stringify({
        userIds: ids,
        fields: [
          "platformProfileId",
          "names.username",
          "names.displayName",
          "names.combinedName",
          "isVerified",
          "isDeleted",
          "created",
          "createdAt",
          "joinedDate",
          "joinDate",
          "description",
          "about",
          "bio",
          "profile.created",
          "statistics.joinDate",
          "accountCreated",
          "isBanned",
        ],
      }),
    }), out);

  await capture("profilePlatform", () =>
    fetch("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": UA },
      body: JSON.stringify({
        profileId: String(id),
        profileType: "User",
        components: [
          { component: "UserProfileHeader" },
          { component: "About" },
          { component: "Statistics" },
        ],
        componentOrdering: ["UserProfileHeader", "About", "Statistics"],
        includeComponentOrdering: true,
        onlyEssentialComponents: false,
      }),
    }), out);

  await capture("profilePlatformFull", () =>
    fetch("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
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
    }), out);

  await capture("html", () =>
    fetch(`https://www.roblox.com/users/${id}/profile`, {
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
    }), out);

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
