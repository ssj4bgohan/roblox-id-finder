import type { LookupErrorCode } from "./types";

export const LOOKUP_ERROR_MESSAGES: Record<LookupErrorCode, string> = {
  rate_limited:
    "A API do Roblox respondeu 429 — muitas buscas ao mesmo tempo. Aguarde alguns segundos e tente de novo.",
  network: "Sem conexão com a API do Roblox. Verifique sua internet e tente de novo.",
  upstream:
    "A API do Roblox está sobrecarregada no momento. Tente de novo em alguns segundos.",
};

export function lookupErrorMessage(code: LookupErrorCode): string {
  return LOOKUP_ERROR_MESSAGES[code];
}

export function lookupErrorCode(status: number): LookupErrorCode {
  if (status === 429) return "rate_limited";
  if (status === 0) return "network";
  return "upstream";
}
