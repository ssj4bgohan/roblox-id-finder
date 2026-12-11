export type LookupStatus = "found" | "not_found" | "error";

/** Erros da API que precisam de mensagens diferentes de "não encontrado". */
export type LookupErrorCode = "rate_limited" | "network" | "upstream";

/** Números públicos da conta. `null` = a API não respondeu para aquele campo. */
export interface RobloxUserStats {
  friends?: number | null;
  followers?: number | null;
  following?: number | null;
  groups?: number | null;
}

export interface RobloxUser {
  id: number;
  name: string;
  displayName: string;
  verified?: boolean;
  created: string | null;
  description: string | null;
  avatar: string | null;
  profileUrl: string;
  stats?: RobloxUserStats | null;
}

export interface LookupResult {
  query: string;
  status: LookupStatus;
  user?: RobloxUser;
  error?: string;
  code?: LookupErrorCode;
}

export interface LookupResponse {
  mode: "live" | "demo";
  results: LookupResult[];
  tookMs: number;
  notice?: string;
}

export interface HistoryEntry {
  id: string;
  terms: string[];
  at: number;
  found: number;
  total: number;
}

export interface FavoriteUser extends RobloxUser {
  savedAt: number;
}
