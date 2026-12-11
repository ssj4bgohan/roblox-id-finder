"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SearchIcon } from "@/components/icons";

export function NotFoundSearch() {
  const router = useRouter();
  const [term, setTerm] = useState("");

  return (
    <form
      className="nf-search"
      onSubmit={(event) => {
        event.preventDefault();
        const value = term.trim();
        if (!value) return;
        router.push(`/?user=${encodeURIComponent(value)}`);
      }}
    >
      <input
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        placeholder="Nome ou ID do Roblox"
        aria-label="Buscar conta do Roblox"
        autoComplete="off"
        spellCheck={false}
      />
      <button type="submit" className="btn-primary" disabled={!term.trim()}>
        <SearchIcon size={16} />
        <span>Buscar</span>
      </button>
    </form>
  );
}
