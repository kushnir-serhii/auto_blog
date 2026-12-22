import ping from "./ping.json";

// Static registry so bundlers (Next, Trigger.dev) see every fixture; no dynamic fs reads.
// Add a JSON file next to this one and register it here.
export const LLM_FIXTURES = {
  ping,
} as const satisfies Record<string, unknown>;

export type LlmFixture = keyof typeof LLM_FIXTURES;
