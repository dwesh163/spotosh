import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: __dirname,
  poweredByHeader: false,
  // Covers are plain <img> tags (see components/track/cover.tsx), so no image host allowlist.
};

export default nextConfig;
