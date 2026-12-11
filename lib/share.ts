import { formatFullDate, formatShortDate } from "./format";
import type { RobloxUser } from "./types";

export interface DiscordShareInput {
  users: RobloxUser[];
  missing?: string[];
  url: string;
}

const clean = (value: string) => value.replace(/`/g, "").trim();

function displaySuffix(user: RobloxUser): string {
  if (!user.displayName || user.displayName === user.name) return "";
  const display = clean(user.displayName);
  return display ? ` (${display})` : "";
}

/**
 * Mensagem pronta para colar no Discord. Markdown enxuto: sem bordas, sem
 * tabelas e sem enfeites — só nome, ID, data, selo e o link da busca.
 */
export function buildDiscordMessage({
  users,
  missing = [],
  url,
}: DiscordShareInput): string {
  if (users.length === 0) return "";

  const notFound = [...new Set(missing.map(clean).filter(Boolean))];

  if (users.length === 1) {
    const user = users[0];
    const created = user.created
      ? `Criada em ${formatFullDate(user.created)}`
      : "Data de criação não informada";
    const verified = user.verified ? " • Verificada ✅" : "";
    const parts = [
      `**${clean(user.name)}** — ID \`${user.id}\``,
      `${created}${verified}`,
    ];
    if (notFound.length > 0) parts.push(`Não encontrados: ${notFound.join(", ")}`);
    parts.push(`via Idora — [${url}](${url})`);
    return parts.join("\n\n");
  }

  const lines = users.map((user) => {
    const since = user.created
      ? `desde ${formatShortDate(user.created)}`
      : "data não informada";
    const verified = user.verified ? " ✅" : "";
    return `\`${clean(user.name)}\`${displaySuffix(user)} — \`${user.id}\` • ${since}${verified}`;
  });

  const parts = [
    `**Idora — ${users.length} IDs encontrados**`,
    lines.join("\n\n"),
  ];
  if (notFound.length > 0) parts.push(`Não encontrados: ${notFound.join(", ")}`);
  parts.push(`via Idora — [${url}](${url})`);

  return parts.join("\n\n");
}
