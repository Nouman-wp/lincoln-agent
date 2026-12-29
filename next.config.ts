import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["langsmith"],
  outputFileTracingIncludes: { "/api/chat": ["./data/lincoln.db"] },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
