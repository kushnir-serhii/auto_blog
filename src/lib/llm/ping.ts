import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createJob, setJobStatus } from "@/lib/db/jobs";
import { runLlmWithUsage } from "@/lib/llm/run-llm-with-usage";
import type { ServiceSupabaseClient } from "@/lib/supabase/service";
import { configureUsageSink } from "@/lib/usage/configure-usage-sink";

// Example LLM feature used by the `example-ping-llm` Trigger.dev task; real features live in
// src/features/<domain>/ and follow the same shape.

export const pingOutputSchema = z.object({
  reply: z.string().min(1),
  topics: z
    .array(z.object({ title: z.string().min(1), score: z.number().min(0).max(1) }))
    .min(1)
    .max(5),
});

export type PingOutput = z.infer<typeof pingOutputSchema>;

export const pingLlm = async ({ jobId, ownerId, topic }: { jobId: string; ownerId: string; topic: string }) => {
  const result = await runLlmWithUsage({
    jobId,
    ownerId,
    task: "scout",
    fixture: "ping",
    schema: pingOutputSchema,
    maxTokens: 512,
    system: "You are a topic scout for a calm, non-medical wellness blog. Reply with JSON only.",
    prompt: `Reply "pong" and suggest up to 3 blog topics about: ${topic}`,
  });
  return { data: result.data, costUsd: result.costUsd, coins: result.coins, model: result.model, mode: result.mode };
};

export const pingJobInputSchema = z.object({
  ownerId: z.uuid(),
  topic: z.string().min(1).max(200),
  // Fixed job id (the task derives it from the run id); random when not given.
  jobId: z.uuid().optional(),
});

export type PingJobInput = z.input<typeof pingJobInputSchema>;

export type PingJobResult = Awaited<ReturnType<typeof pingLlm>> & {
  jobId: string;
  // "supabase": jobs + usage_events rows written; "memory": no service env, usage kept in memory.
  sink: "supabase" | "memory";
};

// Whole example job: jobs row (kind example) → running → LLM call with usage → succeeded / failed.
// `client` defaults to the service client from env; null runs without a DB (memory sink).
export const runPingJob = async (
  input: PingJobInput,
  client?: ServiceSupabaseClient | null,
): Promise<PingJobResult> => {
  const { ownerId, topic, jobId: fixedJobId } = pingJobInputSchema.parse(input);
  const configured = client === undefined ? configureUsageSink() : configureUsageSink(client);
  const db = configured.client;

  const jobId = db ? (await createJob(db, { id: fixedJobId, ownerId, kind: "example" })).id : (fixedJobId ?? randomUUID());

  if (db) await setJobStatus(db, jobId, "running");
  try {
    const out = await pingLlm({ jobId, ownerId, topic });
    if (db) await setJobStatus(db, jobId, "succeeded");
    return { ...out, jobId, sink: configured.kind };
  } catch (error) {
    // Best effort: the original error is what the task (and its retry) must see.
    if (db) {
      await setJobStatus(db, jobId, "failed", error instanceof Error ? error.message : "unknown error").catch(
        () => undefined,
      );
    }
    throw error;
  }
};
