import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    const rawBackend = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
    const backendUrl =
      rawBackend.startsWith("http://") || rawBackend.startsWith("https://")
        ? rawBackend
        : `http://${rawBackend}`;
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
