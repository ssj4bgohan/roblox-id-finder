import type { Metadata, Viewport } from "next";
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
  authors: [{ name: "gohan" }],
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
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
  ],
};

const themeScript = `
try {
  var stored = localStorage.getItem('ridf:theme');
  var system = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme =
    stored === 'light' || stored === 'dark' ? stored : system;
} catch (error) {
  document.documentElement.dataset.theme = 'light';
}
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="ID Finder" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
