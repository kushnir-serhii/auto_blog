import { callLlm, type CallLlmInput, type CallLlmResult } from "@/lib/llm/client";
import { llmCostUsd, usdToCoins } from "@/lib/usage/cost";
import { recordUsage } from "@/lib/usage/record-usage";

// The only LLM entry point for features and Trigger.dev tasks: one call → one usage event.
// Fixture calls are recorded too (cost computed normally, units.mode = "fixture").
// `coins` is what the call costs in coins (usdToCoins), for the task's coin_charge.

export type RunLlmInput<T> = CallLlmInput<T> & { jobId: string; ownerId: string };
export type RunLlmResult<T> = CallLlmResult<T> & { costUsd: number; coins: number };

export const runLlmWithUsage = async <T>({ jobId, ownerId, ...input }: RunLlmInput<T>): Promise<RunLlmResult<T>> => {
  const result = await callLlm(input);
  const costUsd = llmCostUsd({ model: result.model, ...result.usage });

  await recordUsage({
    jobId,
    ownerId,
    provider: "anthropic",
    model: result.model,
    units: { ...result.usage, task: input.task, mode: result.mode },
    costUsd,
  });

  return { ...result, costUsd, coins: usdToCoins(costUsd) };
};
