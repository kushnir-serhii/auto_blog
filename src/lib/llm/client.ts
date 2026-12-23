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
  // Fixture mode only: `{{name}}` placeholders in the fixture's strings are replaced with these values
  // (e.g. the blog fixture is filled with the topic title), so a fixture run still reads like the input.
  fixtureVars?: Readonly<Record<string, string>>;
  // Overrides the default 60 s request timeout (long articles take longer to generate).
  timeoutMs?: number;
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
  // Live calls only: the tokens the failed reply still cost (runLlmWithUsage logs them).
  readonly usage: LlmUsage | null;

  constructor(
    kind: LlmOutputErrorKind,
    mode: LlmMode,
    model: ModelId,
    issues: z.core.$ZodIssue[] = [],
    usage: LlmUsage | null = null,
  ) {
    super(`LLM output error (${kind}, ${mode}, ${model})`);
    this.name = "LlmOutputError";
    this.kind = kind;
    this.mode = mode;
    this.model = model;
    this.issues = issues;
    this.usage = usage;
  }
}

const parseOutput = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  mode: LlmMode,
  model: ModelId,
  usage: LlmUsage | null = null,
): T => {
  const result = schema.safeParse(value);
  if (!result.success) throw new LlmOutputError("schema_mismatch", mode, model, result.error.issues, usage);
  return result.data;
};

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

// Replaces `{{name}}` in every string of a fixture (unknown names stay as they are).
export const fillFixture = (value: unknown, vars: Readonly<Record<string, string>>): unknown => {
  if (typeof value === "string") return value.replace(PLACEHOLDER, (match, name: string) => vars[name] ?? match);
  if (Array.isArray(value)) return value.map((item) => fillFixture(item, vars));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillFixture(item, vars)]));
  }
  return value;
};

// Rough chars/4 token estimate so fixture runs still log plausible usage and cost.
const estimateTokens = (text: string): number => Math.max(1, Math.ceil(text.length / 4));

const callFixture = <T>(input: CallLlmInput<T>, model: ModelId): CallLlmResult<T> => {
  const stored: unknown = LLM_FIXTURES[input.fixture];
  const raw = input.fixtureVars ? fillFixture(stored, input.fixtureVars) : stored;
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
  const body = {
    model,
    max_tokens: input.maxTokens,
    system: input.system,
    messages: [{ role: "user" as const, content: input.prompt }],
    // zodOutputFormat keeps the keywords structured outputs accept and moves the rest (min / max,
    // lengths, maxItems) into descriptions; the full zod schema still validates the reply below.
    output_config: { format: zodOutputFormat(input.schema) },
  };
  const client = getClient(apiKey);
  const message = input.timeoutMs
    ? await client.messages.create(body, { timeout: input.timeoutMs })
    : await client.messages.create(body);

  const usage: LlmUsage = {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    webSearches: message.usage.server_tool_use?.web_search_requests ?? 0,
  };

  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  if (!text) throw new LlmOutputError("no_text", "live", model, [], usage);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new LlmOutputError("invalid_json", "live", model, [], usage);
  }

  return { data: parseOutput(input.schema, json, "live", model, usage), model, mode: "live", usage };
};

export const callLlm = async <T>(input: CallLlmInput<T>): Promise<CallLlmResult<T>> => {
  const model = modelForTask(input.task);
  const env = getAnthropicEnv();
  return env ? callLive(input, model, env.ANTHROPIC_API_KEY) : callFixture(input, model);
};
