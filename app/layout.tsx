import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Roblox ID Finder — encontre IDs em um piscar",
  description:
    "Busque o ID de qualquer conta do Roblox a partir do nome de usuário. Avatar, data de criação, cópia em um clique, exportação CSV/JSON, favoritos e histórico — grátis e sem login.",
  applicationName: "Roblox ID Finder",
  keywords: [
    "roblox id",
    "roblox id finder",
    "id do roblox",
    "buscar id roblox",
    "roblox user id",
    "nome de usuário roblox",
  ],
  authors: [{ name: "Roblox ID Finder" }],
  openGraph: {
    title: "Roblox ID Finder — encontre IDs em um piscar",
    description:
      "Cole vários nomes de usuário e receba o ID, o avatar e a data de criação de cada conta do Roblox.",
    type: "website",
    locale: "pt_BR",
    siteName: "Roblox ID Finder",
  },
  twitter: {
    card: "summary_large_image",
    title: "Roblox ID Finder — encontre IDs em um piscar",
    description:
      "Busca em lote, cópia instantânea, exportação e favoritos. Grátis, sem login.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#06070c" },
    { media: "(prefers-color-scheme: light)", color: "#f5f6fb" },
  ],
};

const themeScript = `
try {
  var stored = localStorage.getItem('ridf:theme');
  document.documentElement.dataset.theme = stored === 'light' || stored === 'dark' ? stored : 'dark';
} catch (error) {
  document.documentElement.dataset.theme = 'dark';
}
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {children}
      </body>
    </html>
  );
}
