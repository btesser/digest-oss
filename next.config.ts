import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  basePath: process.env.NEXT_PUBLIC_DIGEST_BASE_PATH || undefined,
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
