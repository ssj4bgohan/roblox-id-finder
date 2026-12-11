const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const ACTIONS = [
  "EditProfile", "QrCode", "Chat", "JoinExperience", "Block", "Unblock", "AddFriend",
  "Unfriend", "AcceptFriendRequest", "PendingFriendRequest", "IgnoreFriendRequest",
  "CannotAddFriend", "AcceptOffNetworkFriendRequest", "AddFriendFromContacts",
  "AddFriendFromContactsSent", "Follow", "Unfollow", "EditAlias", "Report",
  "JoinCommunity", "CancelJoinCommunityRequest", "ViewCommunity", "ViewFullProfile",
  "CopyLink", "LeaveCommunity", "MakePrimaryCommunity", "RemovePrimaryCommunity",
  "ShareProfile", "ConfigureCommunity", "ClaimCommunityOwnership",
  "ChangeCommunityOwner", "ViewInventory", "ViewFavorites", "TradeItems",
  "LogInToAddConnection", "SignUpToAddConnection", "ImpersonateUser", "EditAvatar",
  "FollowUser", "UnfollowUser",
];

async function getProfile(id: number, components: unknown[], extra: Record<string, unknown> = {}) {
  const response = await fetch("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": UA,
      origin: "https://www.roblox.com",
      referer: `https://www.roblox.com/users/${id}/profile`,
    },
    body: JSON.stringify({
      profileId: String(id),
      profileType: "User",
      components,
      includeComponentOrdering: true,
      ...extra,
    }),
  });
  const text = await response.text();
  return { status: response.status, text };
}

export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const url = new URL(context.request.url);
  const id = Number(url.searchParams.get("ids")?.split(",")[0] ?? "156");
  const out: Record<string, unknown> = { id };

  const fullComponents = [
    { component: "UserProfileHeader" },
    { component: "Actions", supportedActions: ACTIONS },
    { component: "About" },
    { component: "CurrentlyWearing" },
    { component: "ContentPosts" },
    { component: "Friends" },
    { component: "Collections" },
    { component: "Communities" },
    { component: "FavoriteExperiences" },
    { component: "RobloxBadges" },
    { component: "PlayerBadges" },
    { component: "Statistics" },
    { component: "Experiences" },
    { component: "Store" },
  ];

  const tests: Array<[string, unknown[], Record<string, unknown>?]> = [
    ["full", fullComponents],
    ["aboutWithActions", [
      { component: "UserProfileHeader" },
      { component: "Actions", supportedActions: ACTIONS },
      { component: "About" },
      { component: "Statistics" },
    ]],
    ["strings", ["UserProfileHeader", "About", "Statistics"]],
    ["aboutOnlyRequired", [{ component: "About", required: true }]],
    ["numberId", [{ component: "UserProfileHeader" }, { component: "About" }], { profileId: id }],
  ];

  for (const [label, components, extra] of tests) {
    try {
      const result = await getProfile(id, components, extra);
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(result.text) as Record<string, unknown>;
      } catch {
        parsed = { raw: result.text.slice(0, 500) };
      }
      const comps = (parsed.components ?? {}) as Record<string, unknown>;
      out[label] = {
        status: result.status,
        keys: Object.keys(comps),
        ordering: parsed.componentOrdering ?? null,
        about: comps.About ?? null,
        statistics: comps.Statistics ?? null,
        error: result.status >= 400 ? result.text.slice(0, 500) : undefined,
      };
    } catch (error) {
      out[label] = { error: String(error) };
    }
  }

  return new Response(JSON.stringify(out), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
};
