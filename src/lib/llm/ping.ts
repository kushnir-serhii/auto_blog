import { z } from "zod";
import { runLlmWithUsage } from "@/lib/llm/run-llm-with-usage";

// Example LLM feature used by the `ping-llm` Trigger.dev task; real features live in
// src/features/<domain>/ and follow the same shape.

export const pingOutputSchema = z.object({
  reply: z.string().min(1),
  topics: z
    .array(z.object({ title: z.string().min(1), score: z.number().min(0).max(1) }))
    .min(1)
    .max(5),
});

export type PingOutput = z.infer<typeof pingOutputSchema>;

export const pingLlm = async ({ jobId, topic }: { jobId: string; topic: string }) => {
  const result = await runLlmWithUsage({
    jobId,
    task: "scout",
    fixture: "ping",
    schema: pingOutputSchema,
    maxTokens: 512,
    system: "You are a topic scout for a calm, non-medical wellness blog. Reply with JSON only.",
    prompt: `Reply "pong" and suggest up to 3 blog topics about: ${topic}`,
  });
  return { data: result.data, costUsd: result.costUsd, model: result.model, mode: result.mode };
};
