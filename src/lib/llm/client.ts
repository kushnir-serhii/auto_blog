import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { getAnthropicEnv } from "@/lib/env";
import { LLM_FIXTURES, type LlmFixture } from "@/lib/llm/fixtures";
import { modelForTask, type LlmTask, type ModelId } from "@/lib/llm/models";

// The only place that talks to the Claude API. Features and tasks go through
// `runLlmWithUsage`, never this file or the SDK directly.
// No ANTHROPIC_API_KEY → fixture mode: canned JSON from ./fixtures, no SDK, no network.

const TIMEOUT_MS = 60_000;
const MAX_SDK_RETRIES = 2;

export type LlmUsage = {
  inputTokens: number;
  outputTokens: number;
  webSearches: number;
};

export type LlmMode = "live" | "fixture";

export type CallLlmInput<T> = {
  task: LlmTask;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  fixture: LlmFixture;
};

export type CallLlmResult<T> = {
  data: T;
  usage: LlmUsage;
  model: ModelId;
  mode: LlmMode;
};

export type LlmOutputErrorKind = "no_text" | "invalid_json" | "schema_mismatch";

export class LlmOutputError extends Error {
  readonly kind: LlmOutputErrorKind;
  readonly mode: LlmMode;
  readonly model: ModelId;
  readonly issues: z.core.$ZodIssue[];

  constructor(kind: LlmOutputErrorKind, mode: LlmMode, model: ModelId, issues: z.core.$ZodIssue[] = []) {
    super(`LLM output error (${kind}, ${mode}, ${model})`);
    this.name = "LlmOutputError";
    this.kind = kind;
    this.mode = mode;
    this.model = model;
    this.issues = issues;
  }
}

const parseOutput = <T>(schema: z.ZodType<T>, value: unknown, mode: LlmMode, model: ModelId): T => {
  const result = schema.safeParse(value);
  if (!result.success) throw new LlmOutputError("schema_mismatch", mode, model, result.error.issues);
  return result.data;
};

// Rough chars/4 token estimate so fixture runs still log plausible usage and cost.
const estimateTokens = (text: string): number => Math.max(1, Math.ceil(text.length / 4));

const callFixture = <T>(input: CallLlmInput<T>, model: ModelId): CallLlmResult<T> => {
  const raw: unknown = LLM_FIXTURES[input.fixture];
  const data = parseOutput(input.schema, raw, "fixture", model);
  return {
    data,
    model,
    mode: "fixture",
    usage: {
      inputTokens: estimateTokens(input.system + input.prompt),
      outputTokens: estimateTokens(JSON.stringify(raw)),
      webSearches: 0,
    },
  };
};

let cached: { key: string; client: Anthropic } | null = null;

// Constructed lazily, only when a key exists.
const getClient = (apiKey: string): Anthropic => {
  if (cached?.key !== apiKey) {
    cached = { key: apiKey, client: new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: MAX_SDK_RETRIES }) };
  }
  return cached.client;
};

const callLive = async <T>(input: CallLlmInput<T>, model: ModelId, apiKey: string): Promise<CallLlmResult<T>> => {
  const message = await getClient(apiKey).messages.create({
    model,
    max_tokens: input.maxTokens,
    system: input.system,
    messages: [{ role: "user", content: input.prompt }],
    // zodOutputFormat keeps the keywords structured outputs accept and moves the rest (min / max,
    // lengths, maxItems) into descriptions; the full zod schema still validates the reply below.
    output_config: { format: zodOutputFormat(input.schema) },
  });

  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  if (!text) throw new LlmOutputError("no_text", "live", model);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new LlmOutputError("invalid_json", "live", model);
  }

  return {
    data: parseOutput(input.schema, json, "live", model),
    model,
    mode: "live",
    usage: {
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
      webSearches: message.usage.server_tool_use?.web_search_requests ?? 0,
    },
  };
};

export const callLlm = async <T>(input: CallLlmInput<T>): Promise<CallLlmResult<T>> => {
  const model = modelForTask(input.task);
  const env = getAnthropicEnv();
  return env ? callLive(input, model, env.ANTHROPIC_API_KEY) : callFixture(input, model);
};
