import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // The local-DB suites share one Supabase gateway (Kong); too many parallel files make it answer
    // "invalid response from the upstream server" at random (seen with 6+ workers). Two workers: ~14 s, stable.
    maxWorkers: 2,
  },
});
