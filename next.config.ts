import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for Docker / Google Cloud Run (`NEXT_OUTPUT=standalone`).
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // libSQL ships native bindings; keep it out of the server bundle.
  serverExternalPackages: ["@libsql/client", "libsql"],
  // Runtime migrations read SQL files from ./drizzle — make sure Vercel traces them.
  outputFileTracingIncludes: {
    "/**": ["./drizzle/**/*"],
  },
};

export default nextConfig;
