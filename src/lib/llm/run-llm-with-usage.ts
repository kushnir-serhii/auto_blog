import { callLlm, LlmOutputError, type CallLlmInput, type CallLlmResult } from "@/lib/llm/client";
import { llmCostUsd, usdToCoins } from "@/lib/usage/cost";
import { recordUsage } from "@/lib/usage/record-usage";

// The only LLM entry point for features and Trigger.dev tasks: one call → one usage event.
// Fixture calls are recorded too (cost computed normally, units.mode = "fixture"). A live reply that
// fails validation (LlmOutputError with usage) was still billed: it is recorded, then rethrown.
// `coins` is what the call costs in coins (usdToCoins), for the task's coin_charge.

export type RunLlmInput<T> = CallLlmInput<T> & { jobId: string; ownerId: string };
export type RunLlmResult<T> = CallLlmResult<T> & { costUsd: number; coins: number };

export const runLlmWithUsage = async <T>({ jobId, ownerId, ...input }: RunLlmInput<T>): Promise<RunLlmResult<T>> => {
  let result: CallLlmResult<T>;
  try {
    result = await callLlm(input);
  } catch (error) {
    if (error instanceof LlmOutputError && error.usage) {
      await recordUsage({
        jobId,
        ownerId,
        provider: "anthropic",
        model: error.model,
        units: { ...error.usage, task: input.task, mode: error.mode, failed: error.kind },
        costUsd: llmCostUsd({ model: error.model, ...error.usage }),
      });
    }
    throw error;
  }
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

// Coins a failed live reply still cost (0 for fixture errors and other failures).
export const failedCallCoins = (error: unknown): number =>
  error instanceof LlmOutputError && error.usage ? usdToCoins(llmCostUsd({ model: error.model, ...error.usage })) : 0;
