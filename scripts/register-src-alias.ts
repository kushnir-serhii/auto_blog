// `node --import ./scripts/register-src-alias.ts <script>.ts`: lets plain-Node scripts (Node type
// stripping, no tsx) import app modules through the `@/` alias, the way Next.js and Vitest resolve
// it (tsconfig `paths`: `@/*` → `./src/*`). `@/lib/env` → `src/lib/env.ts` (or `.tsx`, `/index.ts`);
// specifiers with an extension are kept. Everything else resolves as usual. Used by `pnpm eval:dedupe`.

import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const SRC = new URL("../src/", import.meta.url);
const CANDIDATE_SUFFIXES = ["", ".ts", ".tsx", "/index.ts"];

const resolveAlias = (specifier: string): string => {
  const base = new URL(specifier.slice(2), SRC).href;
  const match = CANDIDATE_SUFFIXES.map((suffix) => `${base}${suffix}`).find((href) => {
    const path = fileURLToPath(href);
    return existsSync(path) && !path.endsWith("/") && /\.[a-z]+$/i.test(path);
  });
  return match ?? base;
};

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier.startsWith("@/") ? resolveAlias(specifier) : specifier, context),
});
