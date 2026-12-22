import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertLocalUrl } from "@/lib/db/local-guard";
import type { Database } from "@/lib/supabase/database.types";

// Test-only helpers for suites that run against the local Supabase stack (`pnpm db:start`).
// They never touch a remote project: every URL is checked to be loopback before use.

export { assertLocalUrl };

export type LocalDbClient = SupabaseClient<Database>;

export type LocalDbConfig = {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
};

const DEFAULT_LOCAL_URL = "http://127.0.0.1:55321";
// Public demo keys every local Supabase stack ships with (`supabase status -o env`); not secrets.
const DEFAULT_LOCAL_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const DEFAULT_LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

const HEALTH_TIMEOUT_MS = 1000;

const fromEnv = (name: string, fallback: string): string => {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
};

// SUPABASE_TEST_URL / SUPABASE_TEST_ANON_KEY / SUPABASE_TEST_SERVICE_ROLE_KEY override the local defaults.
export const getLocalDbConfig = (): LocalDbConfig => {
  const url = fromEnv("SUPABASE_TEST_URL", DEFAULT_LOCAL_URL).replace(/\/+$/, "");
  assertLocalUrl(url);
  return {
    url,
    anonKey: fromEnv("SUPABASE_TEST_ANON_KEY", DEFAULT_LOCAL_ANON_KEY),
    serviceRoleKey: fromEnv("SUPABASE_TEST_SERVICE_ROLE_KEY", DEFAULT_LOCAL_SERVICE_ROLE_KEY),
  };
};

// Quick health probe; false (never throws) when the stack is stopped or Docker is down.
export const isLocalDbReachable = async (
  config: LocalDbConfig,
  timeoutMs: number = HEALTH_TIMEOUT_MS,
): Promise<boolean> => {
  try {
    const response = await fetch(`${config.url}/auth/v1/health`, {
      headers: { apikey: config.anonKey },
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
};

const createLocalClient = (config: LocalDbConfig, key: string): LocalDbClient => {
  assertLocalUrl(config.url);
  return createClient<Database>(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
};

// Service role: bypasses RLS. Used to arrange data and promote roles.
export const createLocalServiceClient = (config: LocalDbConfig): LocalDbClient =>
  createLocalClient(config, config.serviceRoleKey);

// Anon key, no session: the `anon` role until signed in.
export const createLocalAnonClient = (config: LocalDbConfig): LocalDbClient =>
  createLocalClient(config, config.anonKey);
