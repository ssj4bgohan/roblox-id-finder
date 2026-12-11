import type { NextConfig } from "next";

// Build estático usado apenas pelo Cloudflare Pages.
// O Worker (OpenNext) e a Vercel usam o build normal, com a rota /api/lookup.
const isStaticExport = process.env.NEXT_STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  // Allow the hosted preview (and local network) to load dev assets.
  allowedDevOrigins: ["*.e2b.app", "*.vercel.app", "localhost", "127.0.0.1"],
  poweredByHeader: false,
  reactStrictMode: true,
  ...(isStaticExport
    ? {
        output: "export" as const,
        // Ignora route handlers (.ts) no export: a API roda como
        // Cloudflare Pages Function em `functions/api/lookup.ts`.
        pageExtensions: ["tsx", "jsx"],
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;
