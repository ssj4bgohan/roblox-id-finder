"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  AlertIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleSlashIcon,
  CopyIcon,
  DiscordIcon,
  DownloadIcon,
  FilterIcon,
  FlaskIcon,
  HistoryIcon,
  InfoIcon,
  LayersIcon,
  RefreshIcon,
  SearchIcon,
  ShareIcon,
  ShieldIcon,
  StarIcon,
  TrashIcon,
  UsersIcon,
  XIcon,
  ZapIcon,
} from "@/components/icons";
import { ResultCard } from "@/components/result-card";
import { ToastStack, type ToastItem, type ToastVariant } from "@/components/toast-stack";
import { LOOKUP_ERROR_MESSAGES } from "@/lib/lookup-errors";
import {
  MAX_TERMS,
  copyToClipboard,
  csvEscape,
  downloadFile,
  formatCount,
  formatRelative,
  splitTerms,
  todayStamp,
} from "@/lib/format";
import { buildDiscordMessage } from "@/lib/share";
import type {
  FavoriteUser,
  HistoryEntry,
  LookupErrorCode,
  LookupResponse,
  LookupResult,
  RobloxUserStats,
} from "@/lib/types";

type TabId = "results" | "favorites" | "history";

type SortKey =
  | "default"
  | "name"
  | "id"
  | "oldest"
  | "newest"
  | "found"
  | "missing";

const SHARE_TEXT =
  "Idora — descubra o ID de qualquer conta do Roblox na hora. Grátis e sem login.";
const SHARE_TITLE = "Idora — Roblox ID Finder";

/**
 * Grupos pequenos + pausa entre eles evitam 50 chamadas simultâneas ao Roblox.
 * O servidor ainda resolve cada grupo em lote e consulta o cache antes de ir
 * à API, então 5 por vez é rápido sem estourar o rate limit.
 */
const LOOKUP_CHUNK_SIZE = 5;
const LOOKUP_CHUNK_GAP_MS = 350;
/** Datas: grupos pequenos, porque cada invocação pode sair por um IP diferente. */
const DETAILS_CHUNK_SIZE = 5;
/** O endpoint de estatísticas atende até 20 IDs; pedimos 8 por vez. */
const STATS_CHUNK_SIZE = 8;
/** Tenta só duas bios por busca: o Roblox não expõe mais em massa. */
const BIO_CHUNK_SIZE = 2;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface DetailsPayload {
  details?: Record<string, { created?: string | null }>;
  remaining?: number[];
  retryAfterMs?: number;
}

class LookupRequestError extends Error {
  code: LookupErrorCode;

  constructor(message: string, code: LookupErrorCode) {
    super(message);
    this.name = "LookupRequestError";
    this.code = code;
  }
}

function codeFromStatus(status: number): LookupErrorCode {
  if (status === 429) return "rate_limited";
  if (status === 0) return "network";
  return "upstream";
}

async function requestLookup(terms: string[]): Promise<LookupResponse> {
  let response: Response;

  try {
    response = await fetch("/api/lookup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ terms }),
    });
  } catch {
    throw new LookupRequestError(LOOKUP_ERROR_MESSAGES.network, "network");
  }

  const data = (await response.json().catch(() => null)) as
    | LookupResponse
    | { error?: string }
    | null;

  if (!response.ok) {
    const code = codeFromStatus(response.status);
    throw new LookupRequestError(LOOKUP_ERROR_MESSAGES[code], code);
  }

  if (!data || !("results" in data)) {
    throw new LookupRequestError(LOOKUP_ERROR_MESSAGES.upstream, "upstream");
  }

  return data;
}

/** Mantém a URL compartilhável: ?user=nome ou ?users=nome1,nome2 */
function syncSearchUrl(terms: string[]) {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);
  url.searchParams.delete("user");
  url.searchParams.delete("users");

  if (terms.length === 1) url.searchParams.set("user", terms[0]);
  else if (terms.length > 1) url.searchParams.set("users", terms.join(","));

  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(window.history.state, "", next);
}

function historyKey(terms: string[]): string {
  return terms.map((term) => term.toLowerCase()).sort().join("|");
}

function dedupeHistory(entries: HistoryEntry[]): HistoryEntry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = historyKey(entry.terms);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function createdTime(iso: string | null): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

function compareResults(a: LookupResult, b: LookupResult, sort: SortKey): number {
  if (sort === "found" || sort === "missing") {
    const aRank = a.status === "found" ? 0 : 1;
    const bRank = b.status === "found" ? 0 : 1;
    return sort === "found" ? aRank - bRank : bRank - aRank;
  }

  const userA = a.user;
  const userB = b.user;
  if (!userA && !userB) return 0;
  if (!userA) return 1;
  if (!userB) return -1;

  switch (sort) {
    case "name":
      return userA.name.localeCompare(userB.name, "pt-BR", { sensitivity: "base" });
    case "id":
      return userA.id - userB.id;
    case "oldest":
    case "newest": {
      const timeA = createdTime(userA.created);
      const timeB = createdTime(userB.created);
      if (timeA === Number.POSITIVE_INFINITY && timeB === Number.POSITIVE_INFINITY) return 0;
      if (timeA === Number.POSITIVE_INFINITY) return 1;
      if (timeB === Number.POSITIVE_INFINITY) return -1;
      return sort === "oldest" ? timeA - timeB : timeB - timeA;
    }
    default:
      return 0;
  }
}

const KEYS = {
  favorites: "ridf:favorites:v2",
  history: "ridf:history:v2",
  draft: "ridf:draft",
};

function readStorage<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function isFavorite(value: unknown): value is FavoriteUser {
  if (!value || typeof value !== "object") return false;
  const candidate = value as FavoriteUser;
  return typeof candidate.id === "number" && typeof candidate.name === "string";
}

function isHistory(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== "object") return false;
  const candidate = value as HistoryEntry;
  return (
    typeof candidate.id === "string" &&
    Array.isArray(candidate.terms) &&
    typeof candidate.at === "number"
  );
}

export function IdFinderApp() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState(3);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [retryingTerm, setRetryingTerm] = useState<string | null>(null);
  const [recoveringIds, setRecoveringIds] = useState<number[]>([]);
  const [results, setResults] = useState<LookupResult[]>([]);
  const [meta, setMeta] = useState<LookupResponse | null>(null);
  const [tab, setTab] = useState<TabId>("results");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<SortKey>("default");
  const [favorites, setFavorites] = useState<FavoriteUser[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const toastSeq = useRef(0);
  const statsSeq = useRef(0);
  const searchSeq = useRef(0);
  const loadingRef = useRef(false);
  const retryingRef = useRef(false);
  const autoRanRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  const allTerms = useMemo(() => splitTerms(input), [input]);
  const terms = useMemo(() => allTerms.slice(0, MAX_TERMS), [allTerms]);

  const pushToast = useCallback((message: string, variant: ToastVariant = "success") => {
    toastSeq.current += 1;
    const id = toastSeq.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  /* ---------------------------------------------------------------- */
  /* Persistência                                                      */
  /* ---------------------------------------------------------------- */
  useEffect(() => {
    setFavorites(readStorage<FavoriteUser>(KEYS.favorites).filter(isFavorite));
    setHistory(
      dedupeHistory(readStorage<HistoryEntry>(KEYS.history).filter(isHistory)).slice(0, 24),
    );

    try {
      const draft = localStorage.getItem(KEYS.draft);
      if (typeof draft === "string") setInput(draft);
    } catch {
      /* ignora */
    }

    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(KEYS.favorites, JSON.stringify(favorites.slice(0, 200)));
    } catch {
      /* ignora */
    }
  }, [favorites, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(KEYS.history, JSON.stringify(history.slice(0, 24)));
    } catch {
      /* ignora */
    }
  }, [history, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(KEYS.draft, input);
      } catch {
        /* ignora */
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input, hydrated]);

  /* ---------------------------------------------------------------- */
  /* Estatísticas (carregadas em segundo plano)                        */
  /* ---------------------------------------------------------------- */
  const applyStats = useCallback((stats: Record<string, RobloxUserStats>) => {
    setResults((prev) =>
      prev.map((item) => {
        if (item.status !== "found" || !item.user) return item;
        const fresh = stats[String(item.user.id)];
        return fresh ? { ...item, user: { ...item.user, stats: fresh } } : item;
      }),
    );

    setFavorites((prev) =>
      prev.map((favorite) => {
        const fresh = stats[String(favorite.id)];
        return fresh ? { ...favorite, stats: fresh } : favorite;
      }),
    );
  }, []);

  const loadStats = useCallback(
    async (ids: number[], token: number) => {
      const unique = [...new Set(ids)];
      for (let index = 0; index < unique.length; index += STATS_CHUNK_SIZE) {
        if (token !== statsSeq.current) return;

        const chunk = unique.slice(index, index + STATS_CHUNK_SIZE);
        try {
          const response = await fetch(`/api/stats?ids=${chunk.join(",")}`);
          if (!response.ok) continue;

          const data = (await response.json()) as {
            stats?: Record<string, RobloxUserStats>;
          };
          if (!data.stats || token !== statsSeq.current) return;
          applyStats(data.stats);
        } catch {
          // Números sociais são um extra: a busca já está na tela.
        }
      }
    },
    [applyStats],
  );

  const applyDetails = useCallback(
    (details: Record<string, { created?: string | null }>) => {
      setResults((prev) =>
        prev.map((item) => {
          if (!item.user) return item;
          const fresh = details[String(item.user.id)];
          if (!fresh?.created) return item;
          return { ...item, user: { ...item.user, created: fresh.created } };
        }),
      );

      setFavorites((prev) =>
        prev.map((favorite) => {
          const fresh = details[String(favorite.id)];
          return fresh?.created ? { ...favorite, created: fresh.created } : favorite;
        }),
      );
    },
    [],
  );

  /**
   * O lote não devolve `created` e o GET individual aceita 30 IDs/min. O
   * servidor reserva 30 por janela; os restantes chegam numa segunda passada,
   * atualizando o card sem deixar "data não informada" como resposta final.
   */
  const loadDates = useCallback(
    async (ids: number[], token: number) => {
      let pending = [...new Set(ids)];
      if (pending.length === 0) return;

      setRecoveringIds(pending);

      for (let round = 0; round < 5 && pending.length > 0; round += 1) {
        if (token !== searchSeq.current) return;

        const remaining: number[] = [];
        let retryAfterMs = 0;

        for (let index = 0; index < pending.length; index += DETAILS_CHUNK_SIZE) {
          if (token !== searchSeq.current) return;

          const chunk = pending.slice(index, index + DETAILS_CHUNK_SIZE);
          let data: DetailsPayload | null = null;

          try {
            const response = await fetch(`/api/details?ids=${chunk.join(",")}`);
            if (response.ok) data = (await response.json()) as DetailsPayload;
          } catch {
            // A próxima passada tenta de novo.
          }

          if (token !== searchSeq.current) return;

          if (!data) {
            remaining.push(...chunk);
            continue;
          }

          if (data.details) applyDetails(data.details);
          retryAfterMs = Math.max(retryAfterMs, Number(data.retryAfterMs) || 0);

          const notDone = Array.isArray(data.remaining)
            ? data.remaining.filter((id) => chunk.includes(id))
            : [];
          remaining.push(...notDone);

          if (index + DETAILS_CHUNK_SIZE < pending.length) await sleep(200);
        }

        pending = [...new Set(remaining)];
        setRecoveringIds(pending);
        if (pending.length === 0) break;

        // Se uma passada foi barrada por 429, espera a janela; se foi erro
        // transitório, tenta de novo em 3s.
        const wait = retryAfterMs > 0 ? Math.min(retryAfterMs + 300, 65_000) : 3_000;
        await sleep(wait);
      }

      if (token === searchSeq.current) setRecoveringIds([]);
    },
    [applyDetails],
  );

  const applyBios = useCallback((bios: Record<string, string>) => {
    setResults((prev) =>
      prev.map((item) => {
        if (item.status !== "found" || !item.user) return item;
        const description = bios[String(item.user.id)];
        return description
          ? { ...item, user: { ...item.user, description } }
          : item;
      }),
    );

    setFavorites((prev) =>
      prev.map((favorite) => {
        const description = bios[String(favorite.id)];
        return description ? { ...favorite, description } : favorite;
      }),
    );
  }, []);

  /**
   * A bio saiu do GET de usuário em 08/2026. Buscamos em segundo plano para
   * não atrasar a busca principal e escondemos o campo quando não existe.
   */
  const loadBios = useCallback(
    async (ids: number[], token: number) => {
      // O Roblox não expõe mais bios; tentar só as duas primeiras evita uma
      // cascata de chamadas inúteis no lote de 50.
      const unique = [...new Set(ids)].slice(0, BIO_CHUNK_SIZE);
      for (let index = 0; index < unique.length; index += BIO_CHUNK_SIZE) {
        if (token !== searchSeq.current) return;
        const chunk = unique.slice(index, index + BIO_CHUNK_SIZE);

        try {
          const response = await fetch(`/api/bio?ids=${chunk.join(",")}`);
          if (!response.ok) continue;

          const data = (await response.json()) as { bios?: Record<string, string> };
          if (!data.bios || token !== searchSeq.current) return;
          applyBios(data.bios);
        } catch {
          // Bio é um extra: o card continua válido sem ela.
        }
      }
    },
    [applyBios],
  );

  /* ---------------------------------------------------------------- */
  /* Busca                                                             */
  /* ---------------------------------------------------------------- */
  const runSearch = useCallback(
    async (rawInput?: string) => {
      if (loadingRef.current) return;

      const source = typeof rawInput === "string" ? rawInput : input;
      const all = splitTerms(source);
      const parsed = all.slice(0, MAX_TERMS);

      if (parsed.length === 0) {
        pushToast("Digite pelo menos um nome ou ID do Roblox.", "info");
        textareaRef.current?.focus();
        return;
      }

      if (source !== input) setInput(source);

      syncSearchUrl(parsed);

      if (all.length > MAX_TERMS) {
        const ignored = all.slice(MAX_TERMS);
        const preview = ignored.slice(0, 4).join(", ");
        const rest = ignored.length > 4 ? ` e mais ${ignored.length - 4}` : "";
        pushToast(
          `Só os ${MAX_TERMS} primeiros foram buscados — ${ignored.length} ${
            ignored.length === 1 ? "nome ignorado" : "nomes ignorados"
          }: ${preview}${rest}`,
          "info",
        );
      }

      searchSeq.current += 1;
      const token = searchSeq.current;
      statsSeq.current += 1;
      loadingRef.current = true;
      setLoading(true);
      setTab("results");
      setFilter("");
      setResults([]);
      setMeta(null);
      setRecoveringIds([]);
      setProgress({ done: 0, total: parsed.length });
      setPendingCount(Math.min(parsed.length, 8));

      const startedAt = Date.now();

      try {
        const chunks: string[][] = [];
        for (let index = 0; index < parsed.length; index += LOOKUP_CHUNK_SIZE) {
          chunks.push(parsed.slice(index, index + LOOKUP_CHUNK_SIZE));
        }

        // Em série e em grupos de 5: nada de 50 requisições simultâneas.
        const settled: PromiseSettledResult<LookupResponse>[] = [];
        let completed = 0;

        for (const [index, termsChunk] of chunks.entries()) {
          try {
            settled.push({ status: "fulfilled", value: await requestLookup(termsChunk) });
          } catch (reason) {
            settled.push({ status: "rejected", reason });
          }

          completed = Math.min(parsed.length, completed + termsChunk.length);
          setProgress({ done: completed, total: parsed.length });

          if (index < chunks.length - 1) await sleep(LOOKUP_CHUNK_GAP_MS);
        }

        const merged: LookupResult[] = [];
        const chunkErrors: LookupErrorCode[] = [];
        let demoNotice: string | undefined;
        let sawDemo = false;

        settled.forEach((outcome, index) => {
          if (outcome.status === "fulfilled") {
            merged.push(...outcome.value.results);
            if (outcome.value.mode === "demo") {
              sawDemo = true;
              demoNotice ??= outcome.value.notice;
            }
            return;
          }

          const code =
            outcome.reason instanceof LookupRequestError
              ? outcome.reason.code
              : "upstream";
          chunkErrors.push(code);
          const message = LOOKUP_ERROR_MESSAGES[code];
          for (const query of chunks[index]) {
            merged.push({ query, status: "error", code, error: message });
          }
        });

        // O servidor já deduplica dentro de cada bloco; aqui garantimos que a
        // mesma conta não apareça duas vezes quando os blocos se cruzam.
        const seenIds = new Set<number>();
        const mergedResults = merged.filter((item) => {
          if (item.status !== "found" || !item.user) return true;
          if (seenIds.has(item.user.id)) return false;
          seenIds.add(item.user.id);
          return true;
        });

        const payload: LookupResponse = {
          mode: sawDemo ? "demo" : "live",
          results: mergedResults,
          tookMs: Date.now() - startedAt,
          ...(demoNotice ? { notice: demoNotice } : {}),
        };

        if (token !== searchSeq.current) return;

        setResults(payload.results);
        setMeta(payload);

        const found = payload.results.filter((item) => item.status === "found").length;
        const errorResults = payload.results.filter((item) => item.status === "error");

        const entryKey = historyKey(parsed);
        setHistory((prev) =>
          [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              terms: parsed,
              at: Date.now(),
              found,
              total: payload.results.length,
            },
            ...prev.filter((entry) => historyKey(entry.terms) !== entryKey),
          ].slice(0, 24),
        );

        if (payload.mode === "live") {
          const idsToEnrich = payload.results
            .filter((item) => item.status === "found" && item.user)
            .map((item) => item.user!.id);
          if (idsToEnrich.length > 0) {
            void loadStats(idsToEnrich, statsSeq.current);
          }

          const idsForBio = payload.results
            .filter((item) => item.status === "found" && item.user && !item.user.description)
            .map((item) => item.user!.id);
          if (idsForBio.length > 0) {
            void loadBios(idsForBio, token);
          }

          const missingDates = payload.results
            .filter((item) => item.status === "found" && item.user && !item.user.created)
            .map((item) => item.user!.id);
          if (missingDates.length > 0) {
            void loadDates(missingDates, token);
          }
        }

        const allCodes = new Set<LookupErrorCode>([
          ...errorResults.map((item) => item.code ?? "upstream"),
          ...chunkErrors,
        ]);

        if (payload.mode === "demo") {
          pushToast("Modo demonstração: a API do Roblox não está acessível aqui.", "info");
        } else if (allCodes.has("rate_limited")) {
          pushToast(LOOKUP_ERROR_MESSAGES.rate_limited, "error");
        } else if (allCodes.has("network")) {
          pushToast(LOOKUP_ERROR_MESSAGES.network, "error");
        } else if (allCodes.has("upstream")) {
          pushToast(LOOKUP_ERROR_MESSAGES.upstream, "error");
        } else if (found === 0) {
          pushToast("Nenhuma conta encontrada. Confira a grafia e tente de novo.", "info");
        }

        if (window.innerWidth < 760) {
          window.setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 120);
        }
      } catch (error) {
        if (token !== searchSeq.current) return;
        setResults([]);
        setMeta(null);
        pushToast(
          error instanceof LookupRequestError
            ? LOOKUP_ERROR_MESSAGES[error.code]
            : "Não foi possível concluir a busca.",
          "error",
        );
      } finally {
        loadingRef.current = false;
        setLoading(false);
        setPendingCount(0);
        setProgress(null);
      }
    },
    [input, loadBios, loadDates, loadStats, pushToast],
  );

  useEffect(() => {
    if (!hydrated || autoRanRef.current) return;
    autoRanRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const single = params.get("user");
    const multi = params.get("users");
    const raw = single ?? (multi ? multi.split(",").join(", ") : "");

    if (!raw.trim()) return;
    setInput(raw);
    void runSearch(raw);
  }, [hydrated, runSearch]);

  const retryTerm = useCallback(
    async (term: string) => {
      const token = searchSeq.current;

      try {
        const data = await requestLookup([term]);
        if (token !== searchSeq.current) return;

        const fresh = data.results[0];
        if (!fresh) throw new Error();

        setResults((prev) => {
          const exists = prev.some((item) => item.query === term);
          return exists
            ? prev.map((item) => (item.query === term ? fresh : item))
            : [...prev, fresh];
        });

        if (fresh.status === "found" && fresh.user) {
          void loadStats([fresh.user.id], statsSeq.current);
          if (!fresh.user.created) void loadDates([fresh.user.id], token);
          pushToast(`${fresh.user.name} encontrado!`, "success");
        } else if (fresh.status === "error") {
          pushToast(fresh.error ?? LOOKUP_ERROR_MESSAGES.upstream, "error");
        } else {
          pushToast("Nenhuma conta encontrada. Confira a grafia e tente de novo.", "info");
        }
      } catch (error) {
        pushToast(
          error instanceof LookupRequestError
            ? LOOKUP_ERROR_MESSAGES[error.code]
            : `Não foi possível consultar "${term}" agora.`,
          "error",
        );
      }
    },
    [loadDates, loadStats, pushToast],
  );

  /**
   * "Tentar de novo" respeita o backoff: 429 espera 3s e erro de rede 1s
   * antes de chamar a API de novo, em vez de disparar na hora.
   */
  const handleRetry = useCallback(
    async (term: string) => {
      if (retryingRef.current) return;
      retryingRef.current = true;

      const current = results.find((item) => item.query === term && item.status === "error");
      // O rate limit do Roblox é por janela de um minuto: repetir em 3s
      // costuma receber outro 429. Dez segundos dá chance de a janela virar.
      const delay =
        current?.code === "rate_limited" ? 10_000 : current?.code === "network" ? 1_000 : 0;

      setRetryingTerm(term);
      try {
        if (delay > 0) {
          pushToast(`Aguarde ${Math.ceil(delay / 1000)}s antes de tentar de novo.`, "info");
          await sleep(delay);
        }
        await retryTerm(term);
      } finally {
        retryingRef.current = false;
        setRetryingTerm(null);
      }
    },
    [pushToast, results, retryTerm],
  );

  const shareApp = useCallback(async () => {
    const found = results
      .filter((item) => item.status === "found" && item.user)
      .map((item) => item.user!);

    let text = SHARE_TEXT;
    if (found.length === 1) {
      text = `${found[0].name} — ID ${found[0].id} no Idora`;
    } else if (found.length > 1) {
      const sample = found
        .slice(0, 3)
        .map((user) => `${user.name} (${user.id})`)
        .join(", ");
      text = `${found.length} IDs do Roblox no Idora: ${sample}${found.length > 3 ? "…" : ""}`;
    }

    const url = window.location.href;
    const mobile =
      window.matchMedia("(max-width: 760px)").matches || navigator.maxTouchPoints > 0;

    if (mobile && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: SHARE_TITLE, text, url });
        return;
      } catch (error) {
        if ((error as DOMException)?.name === "AbortError") return;
      }
    }

    const copied = await copyToClipboard(`${text}\n${url}`);
    pushToast(
      copied ? "Link copiado — só colar! 🔗" : "Não foi possível compartilhar agora.",
      copied ? "success" : "error",
    );
  }, [pushToast, results]);

  const handleCopy = useCallback(
    async (text: string, label = "Copiado!") => {
      const ok = await copyToClipboard(text);
      pushToast(
        ok ? label : "O navegador bloqueou a cópia. Selecione o texto manualmente.",
        ok ? "success" : "error",
      );
    },
    [pushToast],
  );

  const toggleFavorite = useCallback(
    (result: LookupResult) => {
      const user = result.user;
      if (!user) return;

      const exists = favorites.some((item) => item.id === user.id);

      if (exists) {
        setFavorites((prev) => prev.filter((item) => item.id !== user.id));
        pushToast(`${user.name} saiu dos favoritos.`, "info");
      } else {
        setFavorites((prev) => [{ ...user, savedAt: Date.now() }, ...prev]);
        pushToast(`${user.name} salvo nos favoritos.`, "success");
      }
    },
    [favorites, pushToast],
  );

  const clearSearch = useCallback(() => {
    searchSeq.current += 1;
    statsSeq.current += 1;
    syncSearchUrl([]);
    setResults([]);
    setMeta(null);
    setProgress(null);
    setRecoveringIds([]);
    setRetryingTerm(null);
    setFilter("");
    setSort("default");
    setInput("");
    setTab("results");
    textareaRef.current?.focus();
  }, []);

  const replayHistory = useCallback(
    (entry: HistoryEntry) => {
      const joined = entry.terms.join(", ");
      setInput(joined);
      void runSearch(joined);
    },
    [runSearch],
  );

  const removeHistory = useCallback((id: string) => {
    setHistory((prev) => prev.filter((entry) => entry.id !== id));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    pushToast("Histórico apagado.", "info");
  }, [pushToast]);

  /* ---------------------------------------------------------------- */
  /* Atalhos e menu                                                    */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        void runSearch();
        return;
      }

      if (event.key === "/" && !typing) {
        event.preventDefault();
        textareaRef.current?.focus();
      }

      if (event.key === "Escape") {
        setExportOpen(false);
        setHowOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [runSearch]);

  useEffect(() => {
    if (!exportOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (exportRef.current && !exportRef.current.contains(event.target as Node)) {
        setExportOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [exportOpen]);

  /* ---------------------------------------------------------------- */
  /* Derivados                                                         */
  /* ---------------------------------------------------------------- */
  const foundUsers = useMemo(
    () =>
      results
        .filter((item) => item.status === "found" && item.user)
        .map((item) => item.user!),
    [results],
  );

  const foundCount = foundUsers.length;
  const missingCount = results.filter((item) => item.status === "not_found").length;
  const errorCount = results.filter((item) => item.status === "error").length;

  const visibleResults = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const filtered = !needle
      ? [...results]
      : results.filter((item) => {
          const user = item.user;
          return (
            item.query.toLowerCase().includes(needle) ||
            user?.name.toLowerCase().includes(needle) ||
            user?.displayName.toLowerCase().includes(needle) ||
            String(user?.id ?? "").includes(needle)
          );
        });

    if (sort === "default") return filtered;
    return filtered.sort((a, b) => compareResults(a, b, sort));
  }, [filter, results, sort]);

  const exportCsv = useCallback(() => {
    if (foundUsers.length === 0) return;
    const rows = [
      ["username", "display_name", "user_id", "profile_url", "created_at"],
      ...foundUsers.map((user) => [
        user.name,
        user.displayName,
        user.id,
        user.profileUrl,
        user.created ?? "",
      ]),
    ];
    const csv =
      "\uFEFF" + rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
    downloadFile(`roblox-ids-${todayStamp()}.csv`, csv, "text/csv");
    pushToast(`CSV com ${foundCount} ${foundCount === 1 ? "conta" : "contas"} exportado.`);
    setExportOpen(false);
  }, [foundCount, foundUsers, pushToast]);

  const exportJson = useCallback(() => {
    if (foundUsers.length === 0) return;
    downloadFile(
      `roblox-ids-${todayStamp()}.json`,
      JSON.stringify(foundUsers, null, 2),
      "application/json",
    );
    pushToast("JSON exportado.", "success");
    setExportOpen(false);
  }, [foundUsers, pushToast]);

  const exportTxt = useCallback(() => {
    if (foundUsers.length === 0) return;
    downloadFile(
      `roblox-ids-${todayStamp()}.txt`,
      foundUsers.map((user) => user.id).join("\n"),
      "text/plain",
    );
    pushToast("Lista de IDs exportada.", "success");
    setExportOpen(false);
  }, [foundUsers, pushToast]);

  const copyAllIds = useCallback(() => {
    if (foundUsers.length === 0) return;
    void handleCopy(
      foundUsers.map((user) => user.id).join("\n"),
      foundCount === 1 ? "1 ID copiado" : `${foundCount} IDs copiados`,
    );
  }, [foundCount, foundUsers, handleCopy]);

  const copyAllForDiscord = useCallback(async () => {
    if (foundUsers.length === 0) return;

    const missing = results
      .filter((item) => item.status === "not_found")
      .map((item) => item.query);
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}`.replace(
      /%2C/gi,
      ",",
    );
    const message = buildDiscordMessage({ users: foundUsers, missing, url });
    const copied = await copyToClipboard(message);

    pushToast(
      copied
        ? `${foundCount} ${foundCount === 1 ? "ID copiado" : "IDs copiados"} para o Discord`
        : "O navegador bloqueou a cópia. Selecione o texto manualmente.",
      copied ? "success" : "error",
    );
  }, [foundCount, foundUsers, pushToast, results]);

  const tabItems: Array<{ id: TabId; label: string; icon: ReactNode; count: number }> = [
    { id: "results", label: "Resultados", icon: <UsersIcon size={15} />, count: results.length },
    { id: "favorites", label: "Favoritos", icon: <StarIcon size={15} />, count: favorites.length },
    { id: "history", label: "Histórico", icon: <HistoryIcon size={15} />, count: history.length },
  ];

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */
  return (
    <div className="app-shell">
      <div className="top-scrim" aria-hidden="true" />

      <div className="aurora" aria-hidden="true">
        <span className="aurora-blob aurora-a" />
        <span className="aurora-blob aurora-b" />
        <span className="aurora-blob aurora-c" />
        <span className="grid-overlay" />
      </div>

      <header className="site-header">
        <a className="brand" href="#top" aria-label="Idora — início">
          <span className="brand-mark" aria-hidden="true">
            <img src="/logo-mark.png" alt="" width={30} height={30} decoding="async" />
          </span>
          <span className="brand-word">Idora</span>
          <span className="brand-chip">Roblox ID Finder</span>
        </a>

        <div className="header-actions">
          <button
            type="button"
            className="ghost-link"
            onClick={() => setHowOpen(true)}
            aria-label="Como funciona"
          >
            <InfoIcon size={15} />
            <span>Como funciona</span>
          </button>

          <button
            type="button"
            className="icon-button"
            onClick={() => void shareApp()}
            aria-label="Compartilhar o Idora"
            title="Compartilhar"
          >
            <ShareIcon size={17} />
          </button>
        </div>
      </header>

      <main className="page" id="top">
        <section className="hero">
          <span className="eyebrow">
            <span className="pulse-dot" aria-hidden="true" />
            Grátis · sem login · busca em lote
          </span>

          <h1>
            Encontre IDs do Roblox
            <br />
            <span className="grad-text">em um piscar.</span>
          </h1>

          <p className="hero-sub">
            Cole vários nomes de usuário — ou IDs — e receba conta, avatar e data de
            criação de cada uma. Copie, exporte e salve favoritos sem sair da página.
          </p>

          <ul className="feature-row" aria-label="Recursos">
            <li>
              <LayersIcon size={15} />
              Até {MAX_TERMS} por busca
            </li>
            <li>
              <CopyIcon size={15} />
              Cópia em um clique
            </li>
            <li>
              <StarIcon size={15} />
              Favoritos e histórico
            </li>
          </ul>
        </section>

        <section className={`search-card ${loading ? "is-loading" : ""}`} aria-label="Buscar contas do Roblox">
          <div className="search-label-row">
            <label htmlFor="terms">Buscar contas do Roblox</label>
            <span className={`term-counter ${allTerms.length >= MAX_TERMS ? "is-full" : ""}`}>
              {formatCount(allTerms.length)}/{MAX_TERMS}
            </span>
          </div>

          <div className="textarea-wrap">
            <textarea
              id="terms"
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              rows={4}
              spellCheck={false}
              autoComplete="off"
              placeholder={"Cole os nomes de usuário aqui\num por linha ou separados por vírgula"}
              aria-describedby="terms-help"
            />
            {input ? (
              <button
                type="button"
                className="clear-input"
                onClick={() => {
                  setInput("");
                  textareaRef.current?.focus();
                }}
                aria-label="Limpar campo de busca"
              >
                <XIcon size={14} />
              </button>
            ) : null}
          </div>

          <div className="search-toolbar">
            <button
              type="button"
              className="btn-primary"
              onClick={() => void runSearch()}
              disabled={loading || terms.length === 0}
            >
              {loading ? <span className="spinner" aria-hidden="true" /> : <SearchIcon size={17} />}
              <span>{loading ? "Buscando…" : "Buscar IDs"}</span>
              {!loading && terms.length > 0 ? (
                <kbd className="btn-kbd">Ctrl ↵</kbd>
              ) : null}
            </button>

            <p className="search-hint" id="terms-help">
              <span>Separe por vírgula, espaço ou linha</span>
              <span className="hint-divider" aria-hidden="true" />
              <span>{MAX_TERMS} nomes por vez</span>
            </p>
          </div>

          {loading ? (
            <div className="search-progress" aria-hidden="true">
              <span />
            </div>
          ) : null}
        </section>

        {meta?.mode === "demo" ? (
          <div className="demo-notice" role="status">
            <span className="demo-icon" aria-hidden="true">
              <FlaskIcon size={18} />
            </span>
            <p>
              <strong>Modo demonstração.</strong> {meta.notice}
            </p>
          </div>
        ) : null}

        <section className="workspace" ref={resultsRef} aria-label="Resultados">
          <div className="workspace-top">
            <div className="tab-list" role="tablist" aria-label="Seções">
              {tabItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  className={`tab ${tab === item.id ? "is-active" : ""}`}
                  onClick={() => setTab(item.id)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.count > 0 ? <em>{formatCount(item.count)}</em> : null}
                </button>
              ))}
            </div>

            {tab === "results" ? (
              <div className="workspace-tools">
                {results.length > 1 ? (
                  <label className="sort-field">
                    <select
                      value={sort}
                      onChange={(event) => setSort(event.target.value as SortKey)}
                      aria-label="Ordenar resultados"
                    >
                      <option value="default">Ordem da busca</option>
                      <option value="name">Nome (A–Z)</option>
                      <option value="id">ID (crescente)</option>
                      <option value="oldest">Mais antigas</option>
                      <option value="newest">Mais recentes</option>
                      <option value="found">Encontradas primeiro</option>
                      <option value="missing">Não encontradas primeiro</option>
                    </select>
                    <ChevronDownIcon size={12} />
                  </label>
                ) : null}

                {results.length > 3 ? (
                  <label className="filter-field">
                    <FilterIcon size={14} />
                    <input
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                      placeholder="Filtrar resultados"
                      aria-label="Filtrar resultados"
                    />
                    {filter ? (
                      <button
                        type="button"
                        onClick={() => setFilter("")}
                        aria-label="Limpar filtro"
                      >
                        <XIcon size={12} />
                      </button>
                    ) : null}
                  </label>
                ) : null}

                {foundUsers.length > 0 ? (
                  <>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={copyAllIds}
                      aria-label="Copiar todos os IDs"
                    >
                      <CopyIcon size={14} />
                      <span>Copiar IDs</span>
                    </button>

                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => void copyAllForDiscord()}
                      aria-label="Copiar tudo para o Discord"
                      title="Copiar nome, ID, data e link para o Discord"
                    >
                      <DiscordIcon size={14} />
                      <span>Copiar tudo</span>
                    </button>

                    <div className="menu-wrap" ref={exportRef}>
                      <button
                        type="button"
                        className={`btn-ghost ${exportOpen ? "is-open" : ""}`}
                        onClick={() => setExportOpen((prev) => !prev)}
                        aria-haspopup="menu"
                        aria-expanded={exportOpen}
                        aria-label="Exportar resultados"
                      >
                        <DownloadIcon size={14} />
                        <span>Exportar</span>
                        <ChevronDownIcon size={12} />
                      </button>

                      {exportOpen ? (
                        <div className="dropdown" role="menu">
                          <button type="button" role="menuitem" onClick={exportCsv}>
                            <span>CSV</span>
                            <small>Excel / Sheets</small>
                          </button>
                          <button type="button" role="menuitem" onClick={exportJson}>
                            <span>JSON</span>
                            <small>Dados completos</small>
                          </button>
                          <button type="button" role="menuitem" onClick={exportTxt}>
                            <span>Lista de IDs</span>
                            <small>Um por linha</small>
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : null}

                {results.length > 0 || input ? (
                  <button
                    type="button"
                    className="btn-ghost is-danger"
                    onClick={clearSearch}
                    aria-label="Limpar busca"
                  >
                    <TrashIcon size={14} />
                    <span>Limpar</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className={`workspace-panel ${tab === "results" ? "is-results" : ""}`}>
            {tab === "results" ? (
              <>
                {meta ? (
                  <div className="result-summary">
                    <span className="summary-stat is-found">
                      <CheckIcon size={12} />
                      {formatCount(foundCount)} {foundCount === 1 ? "encontrado" : "encontrados"}
                    </span>
                    {missingCount > 0 ? (
                      <span className="summary-stat is-missing">
                        <CircleSlashIcon size={12} />
                        {formatCount(missingCount)} não {missingCount === 1 ? "encontrado" : "encontrados"}
                      </span>
                    ) : null}
                    {errorCount > 0 ? (
                      <span className="summary-stat is-error-summary">
                        <AlertIcon size={12} />
                        {formatCount(errorCount)} com erro
                      </span>
                    ) : null}
                    <span className="summary-stat is-time">
                      <ZapIcon size={12} />
                      {formatCount(meta.tookMs)} ms
                    </span>
                    <span className="summary-mode">
                      {meta.mode === "demo" ? "dados de demonstração" : "API oficial do Roblox"}
                    </span>
                  </div>
                ) : null}

                {loading ? (
                  <div className="skeleton-list" aria-busy="true" aria-label="Buscando contas">
                    {Array.from({ length: pendingCount }).map((_, index) => (
                      <div
                        className="skeleton-row"
                        key={index}
                        style={{ "--index": index } as CSSProperties}
                      >
                        <span className="skeleton-avatar" />
                        <div className="skeleton-lines">
                          <span />
                          <span />
                        </div>
                        <span className="skeleton-action" />
                      </div>
                    ))}
                    <p className="skeleton-caption" aria-live="polite">
                      <span className="spinner is-small" aria-hidden="true" />
                      {progress
                        ? `Buscando ${progress.done}/${progress.total}…`
                        : "Consultando a API pública do Roblox…"}
                    </p>
                  </div>
                ) : results.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-art" aria-hidden="true">
                      <span className="empty-avatar">
                        <UsersIcon size={26} />
                      </span>
                    </div>
                    <h2>Pronto quando você estiver</h2>
                    <p>
                      Cole um ou vários nomes de usuário (ou IDs) para começar. Cada
                      resultado vem com avatar, data de criação e cópia instantânea.
                    </p>
                  </div>
                ) : visibleResults.length === 0 ? (
                  <div className="no-match">
                    <FilterIcon size={18} />
                    <p>Nada encontrado para “{filter}”.</p>
                    <button type="button" className="link-button" onClick={() => setFilter("")}>
                      Limpar filtro
                    </button>
                  </div>
                ) : (
                  <ul className="result-list" aria-live="polite">
                    {visibleResults.map((result, index) => (
                      <ResultCard
                        key={`${result.query}-${result.user?.id ?? result.status}`}
                        result={result}
                        index={index}
                        favorite={
                          !!result.user &&
                          favorites.some((favorite) => favorite.id === result.user?.id)
                        }
                        onCopy={handleCopy}
                        onToggleFavorite={toggleFavorite}
                        onRetry={handleRetry}
                        retrying={retryingTerm === result.query}
                        recoveringDate={
                          !!result.user && recoveringIds.includes(result.user.id)
                        }
                      />
                    ))}
                  </ul>
                )}
              </>
            ) : null}

            {tab === "favorites" ? (
              favorites.length === 0 ? (
                <div className="empty-state is-compact">
                  <div className="empty-art is-small" aria-hidden="true">
                    <span className="empty-avatar">
                      <StarIcon size={22} />
                    </span>
                  </div>
                  <h2>Nenhum favorito ainda</h2>
                  <p>Toque na estrela de qualquer resultado para guardar a conta aqui.</p>
                  <button type="button" className="link-button" onClick={() => setTab("results")}>
                    Ver resultados
                    <ArrowUpRightIcon size={13} />
                  </button>
                </div>
              ) : (
                <>
                  <ul className="result-list">
                    {favorites.map((favorite, index) => (
                      <ResultCard
                        key={favorite.id}
                        result={{
                          query: favorite.name,
                          status: "found",
                          user: favorite,
                        }}
                        index={index}
                        favorite
                        onCopy={handleCopy}
                        onToggleFavorite={toggleFavorite}
                        onRetry={handleRetry}
                      />
                    ))}
                  </ul>
                  <div className="panel-footer">
                    <span>{favorites.length} {favorites.length === 1 ? "conta salva" : "contas salvas"} neste navegador</span>
                    <button
                      type="button"
                      className="link-button is-danger"
                      onClick={() => {
                        setFavorites([]);
                        pushToast("Favoritos limpos.", "info");
                      }}
                    >
                      <TrashIcon size={13} />
                      Limpar favoritos
                    </button>
                  </div>
                </>
              )
            ) : null}

            {tab === "history" ? (
              history.length === 0 ? (
                <div className="empty-state is-compact">
                  <div className="empty-art is-small" aria-hidden="true">
                    <span className="empty-avatar">
                      <HistoryIcon size={22} />
                    </span>
                  </div>
                  <h2>Seu histórico aparece aqui</h2>
                  <p>As últimas buscas ficam salvas neste navegador — sem conta, sem servidor.</p>
                </div>
              ) : (
                <>
                  <div className="history-list">
                    {history.map((entry) => (
                      <div className="history-row" key={entry.id}>
                        <span className="history-icon" aria-hidden="true">
                          <HistoryIcon size={15} />
                        </span>

                        <div className="history-body">
                          <p className="history-terms">{entry.terms.join(", ")}</p>
                          <span className="history-meta">
                            {entry.total} {entry.total === 1 ? "termo" : "termos"} ·{" "}
                            {entry.found} {entry.found === 1 ? "encontrado" : "encontrados"} ·{" "}
                            {formatRelative(entry.at)}
                          </span>
                        </div>

                        <div className="history-actions">
                          <button
                            type="button"
                            className="btn-secondary is-compact"
                            onClick={() => replayHistory(entry)}
                          >
                            <RefreshIcon size={13} />
                            <span>Buscar de novo</span>
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => removeHistory(entry.id)}
                            aria-label={`Remover busca "${entry.terms.join(", ")}" do histórico`}
                          >
                            <XIcon size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="panel-footer">
                    <span>Somente neste navegador</span>
                    <button type="button" className="link-button is-danger" onClick={clearHistory}>
                      <TrashIcon size={13} />
                      Limpar histórico
                    </button>
                  </div>
                </>
              )
            ) : null}
          </div>
        </section>

        <div className="shortcut-bar" aria-label="Atalhos de teclado">
          <span>
            <kbd>/</kbd> focar busca
          </span>
          <span>
            <kbd>Ctrl</kbd>
            <kbd>↵</kbd> buscar
          </span>
          <span>
            <kbd>Esc</kbd> fechar menus
          </span>
          <span className="shortcut-note">
            <ShieldIcon size={13} /> dados direto da API pública do Roblox
          </span>
        </div>
      </main>

      <footer className="site-footer">
        <div className="footer-brand">
          <span className="brand-mark is-small" aria-hidden="true">
            <img src="/logo-mark.png" alt="" width={26} height={26} decoding="async" />
          </span>
          <div>
            <strong>Idora</strong>
            <p>Encontre qualquer ID do Roblox.</p>
          </div>
        </div>

        <a
          className="footer-credit"
          href="https://discord.com/users/1464742508402839774"
          target="_blank"
          rel="noreferrer noopener"
          title="Falar com Gohan no Discord"
        >
          <DiscordIcon size={16} />
          Feito por <strong>Gohan</strong>
        </a>
      </footer>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {howOpen ? (
        <div
          className="modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setHowOpen(false);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="how-title">
            <span className="sheet-grabber" aria-hidden="true" />
            <div className="modal-head">
              <div>
                <span className="eyebrow is-small">Guia rápido</span>
                <h2 id="how-title">Como funciona</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setHowOpen(false)}
                aria-label="Fechar"
              >
                <XIcon size={16} />
              </button>
            </div>

            <ol className="how-steps">
              <li>
                <span className="step-num">1</span>
                <div>
                  <h3>Cole os nomes</h3>
                  <p>
                    Vírgula, espaço ou uma por linha — tanto faz. IDs numéricos também
                    são aceitos e resolvidos direto.
                  </p>
                </div>
              </li>
              <li>
                <span className="step-num">2</span>
                <div>
                  <h3>Buscamos em lote</h3>
                  <p>
                    A busca acontece na API pública do Roblox, em paralelo, com cache de
                    10 minutos e novas tentativas automáticas.
                  </p>
                </div>
              </li>
              <li>
                <span className="step-num">3</span>
                <div>
                  <h3>Copie e organize</h3>
                  <p>
                    Copie um ID, todos de uma vez ou uma mensagem pronta para o
                    Discord; exporte em CSV/JSON ou salve contas nos favoritos.
                  </p>
                </div>
              </li>
            </ol>

            <div className="modal-note">
              <ShieldIcon size={16} />
              <p>
                Sem login, sem senha e sem armazenar suas buscas em servidores. O
                histórico e os favoritos vivem apenas no seu dispositivo.
              </p>
            </div>

            <button
              type="button"
              className="btn-primary is-block"
              onClick={() => {
                setHowOpen(false);
                textareaRef.current?.focus();
              }}
            >
              <SearchIcon size={16} />
              Começar a buscar
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
