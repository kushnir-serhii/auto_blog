import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next dev indicator overlaps the bottom nav and sidebar footer in UI-check screenshots.
  devIndicators: false,
  // Supabase site_url is http://127.0.0.1:3000; let next dev serve its scripts on that host too.
  allowedDevOrigins: ["127.0.0.1"],
  // `/` has no page of its own: the dashboard starts at Topics.
  redirects: async () => [{ source: "/", destination: "/topics", permanent: false }],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
