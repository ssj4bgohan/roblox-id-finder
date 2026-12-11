"use client";

import { memo, type CSSProperties } from "react";
import {
  AlertIcon,
  ArrowUpRightIcon,
  CheckIcon,
  CircleSlashIcon,
  CopyIcon,
  RefreshIcon,
  StarIcon,
} from "@/components/icons";
import { UserAvatar } from "@/components/user-avatar";
import { formatMonthYear } from "@/lib/format";
import type { LookupResult } from "@/lib/types";

interface ResultCardProps {
  result: LookupResult;
  index: number;
  favorite: boolean;
  onCopy: (text: string, label?: string) => void;
  onToggleFavorite: (result: LookupResult) => void;
  onRetry: (term: string) => void;
}

export const ResultCard = memo(function ResultCard({
  result,
  index,
  favorite,
  onCopy,
  onToggleFavorite,
  onRetry,
}: ResultCardProps) {
  const style = { "--index": index } as CSSProperties;

  if (result.status === "found" && result.user) {
    const { user } = result;

    return (
      <li className="result-card" style={style}>
        <div className="avatar-wrap">
          <UserAvatar user={user} size={58} />
          <span className="avatar-status" aria-label="Conta encontrada" />
        </div>

        <div className="identity">
          <div className="identity-top">
            <span className="username">{user.name}</span>
            {user.verified ? (
              <span className="verified-badge" title="Conta verificada pelo Roblox" aria-label="Conta verificada pelo Roblox">
                <CheckIcon size={10} />
              </span>
            ) : null}
            {user.displayName && user.displayName !== user.name ? (
              <span className="displayname">{user.displayName}</span>
            ) : null}
          </div>

          <div className="identity-meta">
            <button
              type="button"
              className="id-chip"
              onClick={() => onCopy(String(user.id), "ID copiado")}
              title="Copiar ID"
            >
              <span className="id-label">ID</span>
              <span className="id-value">{user.id}</span>
              <CopyIcon size={12} />
            </button>
            <span className="meta-sep" aria-hidden="true" />
            <span className="meta-text">conta desde {formatMonthYear(user.created)}</span>
          </div>

          {user.description ? (
            <p className="card-bio" title={user.description}>
              {user.description}
            </p>
          ) : null}
        </div>

        <div className="card-actions">
          <button
            type="button"
            className={`icon-button star ${favorite ? "is-active" : ""}`}
            onClick={() => onToggleFavorite(result)}
            aria-pressed={favorite}
            aria-label={
              favorite
                ? `Remover ${user.name} dos favoritos`
                : `Salvar ${user.name} nos favoritos`
            }
            title={favorite ? "Remover dos favoritos" : "Salvar nos favoritos"}
          >
            <StarIcon size={17} />
          </button>

          <a
            className="icon-button"
            href={user.profileUrl}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={`Abrir perfil de ${user.name} no Roblox`}
            title="Abrir perfil no Roblox"
          >
            <ArrowUpRightIcon size={17} />
          </a>

          <button
            type="button"
            className="btn-copy"
            onClick={() => onCopy(String(user.id), "ID copiado")}
            aria-label={`Copiar ID ${user.id}`}
          >
            <CopyIcon size={14} />
            <span>Copiar ID</span>
          </button>
        </div>
      </li>
    );
  }

  if (result.status === "error") {
    return (
      <li className="result-card is-error" style={style}>
        <div className="avatar-wrap">
          <span className="fallback-avatar is-error">
            <AlertIcon size={22} />
          </span>
        </div>

        <div className="identity">
          <div className="identity-top">
            <span className="username">{result.query}</span>
            <span className="status-tag is-error">falhou</span>
          </div>
          <p className="card-message">
            {result.error ?? "Não foi possível consultar esta conta."}
          </p>
        </div>

        <div className="card-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onRetry(result.query)}
            aria-label="Tentar de novo"
          >
            <RefreshIcon size={14} />
            <span>Tentar de novo</span>
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="result-card is-missing" style={style}>
      <div className="avatar-wrap">
        <span className="fallback-avatar">
          <CircleSlashIcon size={22} />
        </span>
      </div>

      <div className="identity">
        <div className="identity-top">
          <span className="username">{result.query}</span>
          <span className="status-tag">não encontrado</span>
        </div>
        <p className="card-message">
          Nenhuma conta com esse nome. Confira a grafia ou tente o ID numérico.
        </p>
      </div>

      <div className="card-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => onRetry(result.query)}
          aria-label="Tentar de novo"
        >
          <RefreshIcon size={14} />
          <span>Tentar de novo</span>
        </button>
      </div>
    </li>
  );
});
