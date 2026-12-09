import type { NextConfig } from "next";

// The app is a browser-side client of Supabase: data is protected by row level
// security in the database, so pages are plain client components and no
// server-side caching is needed. Cache Components stays off for predictability.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Run PostCSS/Tailwind inside the Next.js process instead of child processes that talk over
  // loopback sockets: Hostinger's build sandbox refuses those (ECONNREFUSED 127.0.0.1).
  // Keep Node 22 there; on Node 24.13.1+ Next.js falls back to child processes.
  experimental: {
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
