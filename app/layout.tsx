import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Idora — encontre IDs do Roblox na hora",
  description:
    "Busque o ID de qualquer conta do Roblox a partir do nome de usuário. Avatar, data de criação, cópia em um clique, exportação CSV/JSON, favoritos e histórico — grátis e sem login.",
  applicationName: "Idora",
  keywords: [
    "roblox id",
    "roblox id finder",
    "id do roblox",
    "buscar id roblox",
    "roblox user id",
    "nome de usuário roblox",
    "idora",
  ],
  authors: [{ name: "Gohan" }],
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Idora — encontre IDs do Roblox na hora",
    description:
      "Cole vários nomes de usuário e receba o ID, o avatar e a data de criação de cada conta do Roblox.",
    type: "website",
    locale: "pt_BR",
    siteName: "Idora",
  },
  twitter: {
    card: "summary_large_image",
    title: "Idora — encontre IDs do Roblox na hora",
    description:
      "Busca em lote, cópia instantânea, exportação e favoritos. Grátis, sem login.",
  },
  appleWebApp: {
    capable: true,
    title: "Idora",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "dark",
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
