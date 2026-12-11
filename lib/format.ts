export const MAX_TERMS = 50;

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/**
 * Divide a entrada em termos únicos, aceitando vírgula, espaço, quebra de
 * linha ou "|". Não aplica o limite de 50 — é usado pela interface para
 * avisar quantos nomes ficaram de fora.
 */
export function splitTerms(input: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];

  for (const token of input.split(/[\s,;|]+/g)) {
    const term = token.trim().replace(/^@+/, "");
    if (!term) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
  }

  return terms;
}

/** Termos que realmente vão para a busca (no máximo `MAX_TERMS`). */
export function parseTerms(input: string): string[] {
  return splitTerms(input).slice(0, MAX_TERMS);
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("pt-BR").format(value);
}

function safeDate(iso: string | null): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "15 de março de 2006" */
export function formatFullDate(iso: string | null): string {
  const date = safeDate(iso);
  if (!date) return "data não informada";
  return `${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]} de ${date.getUTCFullYear()}`;
}

/** "15/03/2006" */
export function formatShortDate(iso: string | null): string {
  const date = safeDate(iso);
  if (!date) return "data não informada";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
}

/** "20 anos", "8 meses" ou "3 dias". */
export function formatAccountAge(iso: string | null): string {
  const created = safeDate(iso);
  if (!created) return "";

  const now = new Date();
  const beforeAnniversary =
    now.getUTCMonth() < created.getUTCMonth() ||
    (now.getUTCMonth() === created.getUTCMonth() &&
      now.getUTCDate() < created.getUTCDate());

  let years = now.getUTCFullYear() - created.getUTCFullYear();
  if (beforeAnniversary) years -= 1;

  if (years >= 1) return `${years} ${years === 1 ? "ano" : "anos"}`;

  let months =
    (now.getUTCFullYear() - created.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - created.getUTCMonth());
  if (now.getUTCDate() < created.getUTCDate()) months -= 1;
  months = Math.max(0, months);

  if (months >= 1) return `${months} ${months === 1 ? "mês" : "meses"}`;

  const days = Math.floor(
    (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      Date.UTC(
        created.getUTCFullYear(),
        created.getUTCMonth(),
        created.getUTCDate(),
      )) /
      86_400_000,
  );

  if (days <= 0) return "hoje";
  return `${days} ${days === 1 ? "dia" : "dias"}`;
}

export function formatRelative(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return "agora mesmo";
  if (diff < hour) {
    const value = Math.max(1, Math.floor(diff / minute));
    return `há ${value} min`;
  }
  if (diff < day) {
    const value = Math.floor(diff / hour);
    return `há ${value} h`;
  }
  if (diff < 7 * day) {
    const value = Math.floor(diff / day);
    return `há ${value} d`;
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
  }).format(new Date(timestamp));
}

export function todayStamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

export function downloadFile(
  filename: string,
  contents: string,
  mime: string,
): void {
  const blob = new Blob([contents], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvEscape(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  if (/[",\n;]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // segue para o fallback
  }

  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
