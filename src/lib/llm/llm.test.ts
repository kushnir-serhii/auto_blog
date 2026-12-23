import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Spy on the SDK constructor: without a key it must never be reached (no network).
const { anthropicCtor, createMock } = vi.hoisted(() => ({
  anthropicCtor: vi.fn(),
  createMock: vi.fn(),
}));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: createMock };
    constructor(opts: unknown) {
      anthropicCtor(opts);
    }
  },
}));

import { callLlm, LlmOutputError } from "@/lib/llm/client";
import { MODELS, modelForTask } from "@/lib/llm/models";
import { pingLlm, pingOutputSchema } from "@/lib/llm/ping";
import { runLlmWithUsage } from "@/lib/llm/run-llm-with-usage";
import { llmCostUsd, usdToCoins } from "@/lib/usage/cost";
import { getMemoryUsageSink } from "@/lib/usage/record-usage";

const base = { system: "sys", prompt: "hello", maxTokens: 256, fixture: "ping" as const };
const OWNER_ID = "6f1c1d1e-9a43-4b8e-8f43-2b7f3c0e9a11";

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  anthropicCtor.mockClear();
  createMock.mockReset();
  getMemoryUsageSink().clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("models", () => {
  it("maps tasks to the cheapest model that fits", () => {
    expect(modelForTask("scout")).toBe("claude-haiku-5-5");
    expect(modelForTask("scoring")).toBe(MODELS.haiku);
    expect(modelForTask("caption")).toBe(MODELS.haiku);
    expect(modelForTask("research")).toBe("claude-sonnet-5-5");
    expect(modelForTask("article")).toBe(MODELS.sonnet);
  });
});

describe("callLlm fixture mode", () => {
  it("returns schema-valid fixture data with no key and never builds the SDK", async () => {
    const result = await callLlm({ ...base, task: "scout", schema: pingOutputSchema });

    expect(result.mode).toBe("fixture");
    expect(result.model).toBe(MODELS.haiku);
    expect(result.data.reply).toBe("pong");
    expect(result.data.topics.length).toBeGreaterThan(0);
    expect(result.usage.inputTokens).toBeGreaterThan(0);
    expect(result.usage.outputTokens).toBeGreaterThan(0);
    expect(anthropicCtor).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("throws a typed error when the fixture does not match the schema", async () => {
    const wrong = z.object({ answer: z.number() });
    const call = callLlm({ ...base, task: "scout", schema: wrong });

    await expect(call).rejects.toBeInstanceOf(LlmOutputError);
    await expect(call).rejects.toMatchObject({ kind: "schema_mismatch", mode: "fixture" });
    expect(anthropicCtor).not.toHaveBeenCalled();
  });
});

describe("callLlm live mode (mocked SDK)", () => {
  const liveMessage = (text: string) => ({
    content: [{ type: "text", text }],
    usage: { input_tokens: 1200, output_tokens: 300, server_tool_use: { web_search_requests: 2, web_fetch_requests: 0 } },
  });

  it("asks for JSON schema output, validates it and reports real usage", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    createMock.mockResolvedValue(liveMessage(JSON.stringify({ reply: "pong", topics: [{ title: "t", score: 0.5 }] })));

    const result = await callLlm({ ...base, task: "article", schema: pingOutputSchema });

    expect(anthropicCtor).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "sk-test", timeout: expect.any(Number) }));
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: MODELS.sonnet,
        max_tokens: 256,
        output_config: { format: expect.objectContaining({ type: "json_schema" }) },
      }),
    );
    expect(result).toMatchObject({ mode: "live", usage: { inputTokens: 1200, outputTokens: 300, webSearches: 2 } });
  });

  it("throws a typed error on non-JSON or off-schema output", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    createMock.mockResolvedValueOnce(liveMessage("not json"));
    await expect(callLlm({ ...base, task: "scout", schema: pingOutputSchema })).rejects.toMatchObject({
      kind: "invalid_json",
      mode: "live",
    });

    createMock.mockResolvedValueOnce(liveMessage(JSON.stringify({ reply: "" })));
    await expect(callLlm({ ...base, task: "scout", schema: pingOutputSchema })).rejects.toMatchObject({
      kind: "schema_mismatch",
      mode: "live",
    });
  });
});

describe("callLlm live mode: long calls and billed failures (007)", () => {
  const liveMessage = (text: string) => ({
    content: [{ type: "text", text }],
    usage: { input_tokens: 2_000, output_tokens: 4_000 },
  });

  it("passes a per-call timeout to the SDK", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    createMock.mockResolvedValue(liveMessage(JSON.stringify({ reply: "pong", topics: [{ title: "t", score: 0.5 }] })));
    await callLlm({ ...base, task: "article", schema: pingOutputSchema, timeoutMs: 240_000 });
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ model: MODELS.sonnet }), { timeout: 240_000 });
  });

  it("records usage for a live reply that fails validation, then rethrows", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    createMock.mockResolvedValueOnce(liveMessage("{ cut off"));
    const call = runLlmWithUsage({ ...base, jobId: "job-live", ownerId: OWNER_ID, task: "article", schema: pingOutputSchema });
    await expect(call).rejects.toMatchObject({ kind: "invalid_json", usage: { inputTokens: 2_000, outputTokens: 4_000 } });
    const costUsd = llmCostUsd({ model: MODELS.sonnet, inputTokens: 2_000, outputTokens: 4_000 });
    expect(getMemoryUsageSink().events).toEqual([
      {
        jobId: "job-live",
        ownerId: OWNER_ID,
        provider: "anthropic",
        model: MODELS.sonnet,
        units: { inputTokens: 2_000, outputTokens: 4_000, webSearches: 0, task: "article", mode: "live", failed: "invalid_json" },
        costUsd,
      },
    ]);
  });
});

describe("llmCostUsd (docs/coins-and-costs.md prices)", () => {
  it("1M in + 1M out: Haiku = $0.60, Sonnet = $12", () => {
    expect(llmCostUsd({ model: MODELS.haiku, inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBe(0.6);
    expect(llmCostUsd({ model: MODELS.sonnet, inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBe(12);
  });

  it("prices a realistic scout call and an article to 5 decimals", () => {
    // Haiku: 8,000 in × $0.10/M + 1,500 out × $0.50/M + 2 searches × $0.01 = 0.0008 + 0.00075 + 0.02
    expect(llmCostUsd({ model: MODELS.haiku, inputTokens: 8_000, outputTokens: 1_500, webSearches: 2 })).toBe(0.02155);
    // Sonnet: 3,000 in × $2/M + 2,500 out × $10/M = 0.006 + 0.025
    expect(llmCostUsd({ model: MODELS.sonnet, inputTokens: 3_000, outputTokens: 2_500 })).toBe(0.031);
    // Rounds to numeric(10,5): 123 Haiku input tokens = 0.0000123 → 0.00001
    expect(llmCostUsd({ model: MODELS.haiku, inputTokens: 123, outputTokens: 0 })).toBe(0.00001);
  });
});

describe("runLlmWithUsage", () => {
  it("records exactly one usage event with the job id, also in fixture mode", async () => {
    const result = await runLlmWithUsage({
      ...base,
      jobId: "job-123",
      ownerId: OWNER_ID,
      task: "scout",
      schema: pingOutputSchema,
    });
    const events = getMemoryUsageSink().events;

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      jobId: "job-123",
      ownerId: OWNER_ID,
      provider: "anthropic",
      model: MODELS.haiku,
      units: { ...result.usage, task: "scout", mode: "fixture" },
      costUsd: llmCostUsd({ model: MODELS.haiku, ...result.usage }),
    });
    expect(result.costUsd).toBe(events[0]?.costUsd);
    expect(result.coins).toBe(usdToCoins(result.costUsd));
    expect(anthropicCtor).not.toHaveBeenCalled();
  });

  it("does not record usage when the call fails validation", async () => {
    await expect(
      runLlmWithUsage({
        ...base,
        jobId: "job-x",
        ownerId: OWNER_ID,
        task: "scout",
        schema: z.object({ nope: z.string() }),
      }),
    ).rejects.toBeInstanceOf(LlmOutputError);
    expect(getMemoryUsageSink().events).toHaveLength(0);
  });

  it("pingLlm (used by the example task) returns data + cost from fixtures", async () => {
    const out = await pingLlm({ jobId: "job-ping", ownerId: OWNER_ID, topic: "evening calm" });
    expect(out.data.reply).toBe("pong");
    expect(out.mode).toBe("fixture");
    expect(out.costUsd).toBeGreaterThanOrEqual(0);
    expect(getMemoryUsageSink().events.map((e) => e.jobId)).toEqual(["job-ping"]);
  });
});

describe("structured output schemas", () => {
  // Structured outputs accept only part of JSON Schema; zodOutputFormat moves the rest into descriptions.
  const UNSUPPORTED = ["minimum", "maximum", "minLength", "maxLength", "maxItems", "exclusiveMinimum", "exclusiveMaximum"];

  const findKeys = (value: unknown, found: Set<string>): Set<string> => {
    if (Array.isArray(value)) value.forEach((item) => findKeys(item, found));
    else if (value !== null && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (UNSUPPORTED.includes(key)) found.add(key);
        if (key === "minItems" && typeof child === "number" && child > 1) found.add("minItems>1");
        findKeys(child, found);
      }
    }
    return found;
  };

  it("sends the scout and ping schemas without unsupported keywords", async () => {
    const { zodOutputFormat } = await vi.importActual<typeof import("@anthropic-ai/sdk/helpers/zod")>(
      "@anthropic-ai/sdk/helpers/zod",
    );
    const { scoutScoreSchema } = await import("@/features/scout/score-schema");
    const { pingOutputSchema } = await import("@/lib/llm/ping");
    for (const schema of [scoutScoreSchema, pingOutputSchema]) {
      const format = zodOutputFormat(schema);
      expect(format.type).toBe("json_schema");
      expect([...findKeys(format.schema, new Set())]).toEqual([]);
    }
  });
});
