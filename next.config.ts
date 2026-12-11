import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the hosted preview (and local network) to load dev assets.
  allowedDevOrigins: ["*.e2b.app", "*.vercel.app", "localhost", "127.0.0.1"],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
