import type { NextConfig } from "next";

const apiInternalUrl = process.env.AIRLOCK_API_INTERNAL_URL || "http://127.0.0.1:8600";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: "/api/backend/:path*",
        destination: `${apiInternalUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
