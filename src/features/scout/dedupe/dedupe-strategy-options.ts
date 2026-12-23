import type { DedupeStrategyId } from "@/features/scout/strategies";

// Labels and one-line hints of the "Duplicate check" select (spec 004 slice 6) and the last-run line.
export type DedupeStrategyOption = { id: DedupeStrategyId; label: string; hint: string };

export const DEDUPE_STRATEGY_OPTIONS = [
  { id: "basic", label: "Basic", hint: "Links and titles — free" },
  { id: "voyage", label: "Voyage embeddings", hint: "Voyage embeddings — catches reworded repeats" },
  { id: "supabase_gte", label: "Supabase gte-small", hint: "Supabase gte-small — free, catches reworded repeats" },
] as const satisfies readonly DedupeStrategyOption[];

export const dedupeStrategyOption = (id: DedupeStrategyId): DedupeStrategyOption => {
  const option = DEDUPE_STRATEGY_OPTIONS.find((candidate) => candidate.id === id);
  if (!option) throw new Error(`no option for dedupe strategy ${id}`);
  return option;
};
