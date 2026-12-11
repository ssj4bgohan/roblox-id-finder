import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://roblox-id-finder.pages.dev",
  ),
  title: "Idora — o ID de qualquer conta do Roblox, na hora",
  description:
    "Cole os nomes e receba ID, avatar e data de criação. Copie, exporte em CSV e salve favoritos. Grátis, sem login.",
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
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
  alternates: { canonical: "/" },
  icons: {
    icon: [{ url: "/icon.png", type: "image/png" }],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Idora — o ID de qualquer conta do Roblox, na hora",
    description:
      "Cole os nomes e receba ID, avatar e data de criação. Copie, exporte em CSV e salve favoritos. Grátis, sem login.",
    type: "website",
    locale: "pt_BR",
    siteName: "Idora",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Idora — encontre o ID de qualquer conta do Roblox",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Idora — o ID de qualquer conta do Roblox, na hora",
    description:
      "Busca em lote, cópia com 1 toque, exportação em CSV e favoritos. Grátis, sem login.",
    images: ["/og.png"],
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
