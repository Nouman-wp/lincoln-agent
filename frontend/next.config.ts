import path from "node:path";
import type { NextConfig } from "next";

const root = path.join(import.meta.dirname, "..");

const nextConfig: NextConfig = {
  serverExternalPackages: ["langsmith"],
  outputFileTracingRoot: root,
  outputFileTracingIncludes: { "/api/chat": ["../data/lincoln.db"] },
  typescript: { tsconfigPath: "../tsconfig.json" },
  turbopack: {
    root,
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
