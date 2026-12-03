import path from "node:path";
import type { NextConfig } from "next";

const root = path.join(__dirname, "../..");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@socialtrade/core", "@socialtrade/db", "@socialtrade/mock-data"],
  serverExternalPackages: ["postgres"],
  outputFileTracingRoot: root,
  turbopack: { root },
  images: { unoptimized: true },
};

export default nextConfig;
