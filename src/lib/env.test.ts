import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getAnthropicEnv, getSupabaseEnv, getTelegramEnv, getTriggerEnv } from "@/lib/env";

const ALL_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ANTHROPIC_API_KEY",
  "TRIGGER_SECRET_KEY",
  "TRIGGER_PROJECT_REF",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
] as const;

describe("env", () => {
  beforeEach(() => {
    for (const name of ALL_VARS) vi.stubEnv(name, undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns null for every group when no vars are set", () => {
    expect(getSupabaseEnv()).toBeNull();
    expect(getAnthropicEnv()).toBeNull();
    expect(getTriggerEnv()).toBeNull();
    expect(getTelegramEnv()).toBeNull();
  });

  it("treats empty strings as unset", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "  ");
    expect(getAnthropicEnv()).toBeNull();
    expect(getTelegramEnv()).toBeNull();
  });

  it("parses a valid supabase group with the service key optional", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    expect(getSupabaseEnv()).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    });
  });

  it("parses valid anthropic, trigger and telegram groups", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-test");
    vi.stubEnv("TRIGGER_SECRET_KEY", "tr_dev_test");
    vi.stubEnv("TRIGGER_PROJECT_REF", "proj_test");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "secret");
    expect(getAnthropicEnv()).toEqual({ ANTHROPIC_API_KEY: "sk-test" });
    expect(getTriggerEnv()).toEqual({
      TRIGGER_SECRET_KEY: "tr_dev_test",
      TRIGGER_PROJECT_REF: "proj_test",
    });
    expect(getTelegramEnv()).toEqual({
      TELEGRAM_BOT_TOKEN: "123:abc",
      TELEGRAM_WEBHOOK_SECRET: "secret",
    });
  });

  it("throws an error naming the var when the supabase url is not a URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not-a-url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    expect(() => getSupabaseEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL must be a valid URL/);
  });

  it("throws an error naming the missing var when a group is partly set", () => {
    vi.stubEnv("TRIGGER_SECRET_KEY", "tr_dev_test");
    expect(() => getTriggerEnv()).toThrow(/TRIGGER_PROJECT_REF is missing/);

    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "secret");
    expect(() => getTelegramEnv()).toThrow(/TELEGRAM_BOT_TOKEN is missing/);
  });
});
