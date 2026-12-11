import type {
  LookupResponse,
  LookupResult,
  RobloxUser,
  RobloxUserStats,
} from "./types";

interface DemoSeed {
  id: number;
  name: string;
  displayName: string;
  created: string;
  description: string;
  verified?: boolean;
  stats?: RobloxUserStats;
}

/**
 * Contas de demonstração usadas quando este ambiente não consegue falar com a
 * API pública do Roblox (por exemplo, uma sandbox sem saída de rede).
 * No deploy real, os dados vêm 100% da API oficial.
 */
const DEMO_USERS: DemoSeed[] = [
  {
    id: 1,
    name: "Roblox",
    displayName: "Roblox",
    verified: true,
    created: "2006-02-27T21:06:40.3Z",
    description: "The official Roblox account.",
  },
  {
    id: 156,
    name: "Builderman",
    displayName: "Builderman",
    verified: true,
    created: "2006-05-22T21:06:40.3Z",
    description: "Fundador. Construindo mundos desde 2006.",
  },
  {
    id: 261,
    name: "Shedletsky",
    displayName: "Shedletsky",
    created: "2006-05-30T01:31:09.703Z",
    description: "Ex-funcionário da Roblox, criador do Sword Fights on the Heights.",
  },
  {
    id: 11879,
    name: "MrDoomBringer",
    displayName: "Mr. Doom Bringer",
    created: "2007-02-26T23:48:37.623Z",
    description: "Lenda dos fóruns e colecionador de chapéus.",
  },
  {
    id: 3042556495,
    name: "Fl4ckk0",
    displayName: "Fl4ckk0",
    created: "2022-04-18T16:03:12.41Z",
    description: "Jogador de front-page e entusiasta de Parkour.",
  },
  {
    id: 81176661,
    name: "Noob",
    displayName: "Noob",
    created: "2011-08-02T02:14:27.903Z",
    description: "O clássico. Camiseta azul, calça verde, sorriso amarelo.",
  },
  {
    id: 129574502,
    name: "Guest",
    displayName: "Guest",
    created: "2013-01-11T20:00:00Z",
    description: "Resquício de uma era em que todo mundo era um convidado.",
  },
  {
    id: 74103552,
    name: "Alex",
    displayName: "Alex",
    created: "2011-03-19T18:44:08.1Z",
    description: "Conta de demonstração para testar a busca por ID.",
  },
  {
    id: 3602457085,
    name: "KreekCraft",
    displayName: "KreekCraft",
    created: "2022-08-01T00:12:45.02Z",
    description: "Criador de conteúdo e colecionador de itens raros.",
  },
  {
    id: 154210698,
    name: "Leah",
    displayName: "Leah ✦",
    created: "2013-07-09T04:27:36.44Z",
    description: "Builder, UI designer e fã de simuladores.",
  },
];


function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const NOT_FOUND_HINTS = ["naoexiste", "nãoexiste", "notfound", "not-found"];

/** Conta fictícia e determinística, usada apenas no modo demonstração. */
function syntheticUser(query: string): RobloxUser {
  const hash = hashString(query.toLowerCase());
  const numeric = /^\d{1,15}$/.test(query);
  const id = numeric
    ? Math.min(Number(query), 9_999_999_999)
    : 1_000_000_000 + (hash % 3_900_000_000);
  const year = 2012 + ((hash >>> 4) % 13);
  const month = ((hash >>> 8) % 12) + 1;
  const day = ((hash >>> 12) % 27) + 1;

  return {
    id,
    name: numeric ? `Conta ${id}` : query,
    displayName: numeric ? `Conta ${id}` : query,
    created: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T12:00:00Z`,
    description:
      "Perfil fictício gerado para o modo demonstração — no deploy, este é o usuário real do Roblox.",
    avatar: null,
    profileUrl: `https://www.roblox.com/users/${id}/profile`,
    stats: {
      friends: 4 + (hash % 180),
      followers: 10 + ((hash >>> 6) % 4_000),
      following: 2 + ((hash >>> 12) % 120),
      groups: (hash >>> 18) % 24,
    },
  };
}

export function demoLookup(terms: string[]): LookupResponse {
  const startedAt = Date.now();
  const seenIds = new Set<number>();
  const results: LookupResult[] = [];

  for (const query of terms) {
    const needle = query.trim().toLowerCase();
    const hit = DEMO_USERS.find(
      (user) => user.name.toLowerCase() === needle || String(user.id) === needle,
    );

    const user: RobloxUser | null = hit
      ? {
          id: hit.id,
          name: hit.name,
          displayName: hit.displayName,
          verified: hit.verified,
          created: hit.created,
          description: hit.description,
          avatar: null,
          profileUrl: `https://www.roblox.com/users/${hit.id}/profile`,
          stats: hit.stats ?? syntheticUser(hit.name).stats,
        }
      : NOT_FOUND_HINTS.some((hint) => needle.includes(hint))
        ? null
        : syntheticUser(query);

    if (!user) {
      results.push({ query, status: "not_found" });
      continue;
    }

    if (seenIds.has(user.id)) continue;
    seenIds.add(user.id);

    results.push({ query, status: "found", user });
  }

  return {
    mode: "demo",
    results,
    tookMs: Date.now() - startedAt,
    notice:
      "Este ambiente não alcançou a API do Roblox, então mostramos contas de demonstração. No deploy, a busca usa os dados reais.",
  };
}
