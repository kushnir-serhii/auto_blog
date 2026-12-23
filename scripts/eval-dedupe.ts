// pnpm eval:dedupe [--strategy <basic|voyage|supabase_gte>]... [--threshold <0..1>] [--live]
//
// Compares the scout duplicate-check strategies on the labeled pairs in evals/dedupe/dataset.json
// (spec 004 slice 8): precision / recall / F1, per-kind rates, a threshold sweep with the best
// threshold, latency and cost. Prints a table and writes evals/dedupe/results/<timestamp>.md + .json
// (git-ignored).
//
// Without --live every provider is forced into fixture mode (hashed vectors, no network), even when
// keys are set: that checks the harness only. --live uses the real keys and is for the owner; it
// refuses a strategy whose env is missing. Live cost is printed, not written to usage_events.
//
// Run by Node type stripping with scripts/register-src-alias.ts resolving the `@/` imports.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parseDedupeDataset } from "@/features/scout/dedupe/eval/dedupe-dataset";
import { datasetSummary, formatEvalMarkdown, formatEvalTable } from "@/features/scout/dedupe/eval/format-eval-report";
import type { DedupeEvalReport } from "@/features/scout/dedupe/eval/format-eval-report";
import { liveRunBlocker, runStrategyEval } from "@/features/scout/dedupe/eval/run-dedupe-eval";
import type { StrategyEvalResult } from "@/features/scout/dedupe/eval/run-dedupe-eval";
import { DEDUPE_STRATEGY_IDS } from "@/features/scout/strategies";
import { getSupabaseEnv, getVoyageEnv } from "@/lib/env";

const DATASET_URL = new URL("../evals/dedupe/dataset.json", import.meta.url);
const RESULTS_URL = new URL("../evals/dedupe/results/", import.meta.url);

const USAGE = "Usage: pnpm eval:dedupe [--strategy <basic|voyage|supabase_gte>]... [--threshold <0..1>] [--live]";

const argsSchema = z.object({
  strategy: z.array(z.enum(DEDUPE_STRATEGY_IDS)).optional(),
  threshold: z.coerce.number().min(0).max(1).optional(),
  live: z.boolean().optional(),
  help: z.boolean().optional(),
});

// Reads an env group; an invalid group (set but broken) counts as missing, with its error shown.
const envPresent = (read: () => unknown): boolean => {
  try {
    return read() !== null;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return false;
  }
};

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    options: {
      strategy: { type: "string", multiple: true },
      threshold: { type: "string" },
      live: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
    strict: true,
  });
  const args = argsSchema.safeParse(values);
  if (!args.success || args.data.help) {
    if (!args.success) console.error(args.error.issues.map((issue) => `--${issue.path.join(".")}: ${issue.message}`).join("\n"));
    console.error(USAGE);
    process.exitCode = args.success ? 0 : 1;
    return;
  }
  const live = args.data.live ?? false;
  const strategies = [...new Set(args.data.strategy ?? DEDUPE_STRATEGY_IDS)];

  if (live) {
    const env = { voyageKey: envPresent(getVoyageEnv), supabase: envPresent(getSupabaseEnv) };
    const blockers = strategies.map((strategy) => liveRunBlocker(strategy, env)).filter((reason) => reason !== null);
    if (blockers.length > 0) {
      console.error(blockers.join("\n"));
      console.error("Nothing was called. Set the env, or pick strategies with --strategy.");
      process.exitCode = 1;
      return;
    }
  }

  const dataset = parseDedupeDataset(JSON.parse(readFileSync(DATASET_URL, "utf8")));
  const results: StrategyEvalResult[] = [];
  for (const strategy of strategies) {
    results.push(await runStrategyEval({ strategy, pairs: dataset.pairs, live, threshold: args.data.threshold }));
  }

  const createdAt = new Date().toISOString();
  const report: DedupeEvalReport = { createdAt, live, dataset: datasetSummary(dataset.pairs), results };
  console.log(formatEvalTable(report));

  // Colons are not allowed in Windows file names.
  const stamp = createdAt.replace(/[:.]/g, "-");
  mkdirSync(RESULTS_URL, { recursive: true });
  const markdownUrl = new URL(`${stamp}.md`, RESULTS_URL);
  writeFileSync(markdownUrl, formatEvalMarkdown(report));
  writeFileSync(new URL(`${stamp}.json`, RESULTS_URL), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nReport: evals/dedupe/results/${stamp}.md (+ .json)`);
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
