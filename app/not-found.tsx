import type { Metadata } from "next";
import Link from "next/link";
import { NotFoundSearch } from "@/components/not-found-search";

export const metadata: Metadata = {
  title: "Página não encontrada — Idora",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="nf-shell">
      <div className="nf-glow" aria-hidden="true" />

      <main className="nf-card">
        <Link className="brand nf-brand" href="/" aria-label="Idora — início">
          <span className="brand-mark" aria-hidden="true">
            <img src="/logo-mark.png" alt="" width={30} height={30} decoding="async" />
          </span>
          <span className="brand-word">Idora</span>
        </Link>

        <div>
          <span className="nf-code">404</span>
        </div>

        <h1>Essa página não existe</h1>
        <p>
          O link pode estar quebrado ou a página foi movida. Busque um ID do Roblox agora
          mesmo:
        </p>

        <NotFoundSearch />

        <Link className="nf-back" href="/">
          ← Voltar para a busca
        </Link>
      </main>
    </div>
  );
}
