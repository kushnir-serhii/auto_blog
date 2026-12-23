import { z } from "zod";

// Env is read lazily: every getter reads process.env when called, never at import time,
// so the build and tests work with no keys. Each getter returns null when none of its
// group's vars are set, and throws an error naming the var when the group is set but invalid.
// NEXT_PUBLIC_* vars are read by literal property access so Next.js can inline them.

type RawEnv = Record<string, string | undefined>;

const nonEmpty = z.string().trim().min(1, "must not be empty");

const supabaseSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url("must be a valid URL"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmpty,
  SUPABASE_SERVICE_ROLE_KEY: nonEmpty.optional(),
});

const anthropicSchema = z.object({
  ANTHROPIC_API_KEY: nonEmpty,
});

const triggerSchema = z.object({
  TRIGGER_SECRET_KEY: nonEmpty,
  TRIGGER_PROJECT_REF: nonEmpty,
});

const voyageSchema = z.object({
  VOYAGE_API_KEY: nonEmpty,
});

const telegramSchema = z.object({
  TELEGRAM_BOT_TOKEN: nonEmpty,
  TELEGRAM_WEBHOOK_SECRET: nonEmpty,
});

export type SupabaseEnv = z.infer<typeof supabaseSchema>;
export type AnthropicEnv = z.infer<typeof anthropicSchema>;
export type TriggerEnv = z.infer<typeof triggerSchema>;
export type TelegramEnv = z.infer<typeof telegramSchema>;
export type VoyageEnv = z.infer<typeof voyageSchema>;

// Empty or whitespace-only values (e.g. copied straight from .env.example) count as unset.
const clean = (raw: RawEnv): RawEnv =>
  Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) =>
      value === undefined || value.trim() === "" ? [] : [[key, value]],
    ),
  );

const parseGroup = <T>(group: string, schema: z.ZodType<T>, raw: RawEnv): T | null => {
  const values = clean(raw);
  if (Object.keys(values).length === 0) return null;

  const result = schema.safeParse(values);
  if (result.success) return result.data;

  const details = result.error.issues
    .map((issue) => {
      const name = issue.path.map(String).join(".") || "(unknown)";
      const reason = values[name] === undefined ? "is missing" : issue.message;
      return `${name} ${reason}`;
    })
    .join("; ");
  throw new Error(`Invalid ${group} env: ${details}`);
};

export const getSupabaseEnv = (): SupabaseEnv | null =>
  parseGroup("Supabase", supabaseSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

export const getAnthropicEnv = (): AnthropicEnv | null =>
  parseGroup("Anthropic", anthropicSchema, {
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  });

export const getTriggerEnv = (): TriggerEnv | null =>
  parseGroup("Trigger.dev", triggerSchema, {
    TRIGGER_SECRET_KEY: process.env.TRIGGER_SECRET_KEY,
    TRIGGER_PROJECT_REF: process.env.TRIGGER_PROJECT_REF,
  });

export const getTelegramEnv = (): TelegramEnv | null =>
  parseGroup("Telegram", telegramSchema, {
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
  });

// Voyage AI embeddings (004 dedupe); null = Voyage fixture vectors.
export const getVoyageEnv = (): VoyageEnv | null =>
  parseGroup("Voyage", voyageSchema, {
    VOYAGE_API_KEY: process.env.VOYAGE_API_KEY,
  });

// True when the Supabase group is set (and valid; invalid env still throws).
export const isSupabaseConfigured = (): boolean => getSupabaseEnv() !== null;

// Topic Scout source fetchers (004): only the literal `live` fetches real feeds. Unset or anything
// else is fixture mode, so agents, tests and CI never hit the network. The owner sets
// SCOUT_SOURCES=live in the Trigger.dev project env.
export type ScoutSourcesMode = "live" | "fixture";

export const getScoutSourcesMode = (): ScoutSourcesMode =>
  process.env.SCOUT_SOURCES?.trim() === "live" ? "live" : "fixture";
