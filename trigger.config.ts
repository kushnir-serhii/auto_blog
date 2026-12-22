import { defineConfig } from "@trigger.dev/sdk";

// Trigger.dev v4 project config. Used only by the Trigger.dev CLI (`pnpm trigger:dev` /
// `pnpm trigger:deploy`, run by the user, never by agents). Next.js never imports this file.
// The placeholder keeps typecheck green with no env; the CLI needs the real ref.
export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_local_placeholder",
  dirs: ["./src/trigger"],
  runtime: "node",
  logLevel: "info",
  // Seconds of compute per run. Scout targets 10–20 s; long writers get headroom.
  maxDuration: 300,
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 3,
      factor: 2,
      minTimeoutInMs: 1_000,
      maxTimeoutInMs: 30_000,
      randomize: true,
    },
  },
});
