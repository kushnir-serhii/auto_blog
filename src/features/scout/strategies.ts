import { DEDUPE_PROVIDERS } from "@/lib/embeddings/providers";

// Duplicate-check strategies a brand can pick (`scout_schedules.dedupe`): `basic` compares links and
// titles; the others are embedding providers and run `basic` first. Labels: dedupe/dedupe-strategy-options.ts;
// logic: dedupe/dedupe-items.ts.
export const DEDUPE_STRATEGY_IDS = ["basic", ...DEDUPE_PROVIDERS] as const;
export type DedupeStrategyId = (typeof DEDUPE_STRATEGY_IDS)[number];

// Default of `scout_schedules.dedupe`.
export const DEFAULT_DEDUPE_STRATEGY: DedupeStrategyId = "voyage";
