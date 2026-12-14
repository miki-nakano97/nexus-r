import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vinext checks multipart POSTs before dispatching API routes. Allow the
  // 20 MiB file plus multipart overhead; /api/files enforces the file limit.
  experimental: { serverActions: { bodySizeLimit: "21mb" } },
};

export default nextConfig;
