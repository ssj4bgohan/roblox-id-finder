export type LookupStatus = "found" | "not_found" | "error";

export interface RobloxUser {
  id: number;
  name: string;
  displayName: string;
  verified?: boolean;
  created: string | null;
  description: string | null;
  avatar: string | null;
  profileUrl: string;
}

export interface LookupResult {
  query: string;
  status: LookupStatus;
  user?: RobloxUser;
  error?: string;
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
