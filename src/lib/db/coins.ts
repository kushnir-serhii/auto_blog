import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";

// Typed wrappers over the coin_* SQL functions (supabase/migrations/*_jobs_usage_ledger.sql).
// Flow: holdCoins(estimate) → run → chargeCoins(actual) on success / releaseCoins on failure.
// Hold / charge / release / grant need the service-role client; getCoinBalance works with any
// client (RLS on coin_ledger: a signed-in user sees only their own balance).

type DbClient = SupabaseClient<Database>;

// Messages the coin functions raise with SQLSTATE P0001 (see the migration header).
export const COIN_ERROR_REASONS = [
  "insufficient_coins",
  "invalid_coins",
  "owner_not_found",
  "job_not_found",
  "no_hold",
] as const;

export type CoinErrorReason = (typeof COIN_ERROR_REASONS)[number];

const RAISE_EXCEPTION = "P0001";

export class CoinLedgerError extends Error {
  readonly reason: CoinErrorReason | "unknown";
  readonly code: string | null;

  constructor(step: string, reason: CoinErrorReason | "unknown", message: string, code: string | null) {
    super(`${step} failed: ${message}`);
    this.name = "CoinLedgerError";
    this.reason = reason;
    this.code = code;
  }
}

type PostgrestLikeError = { code?: string; message: string };

const reasonOf = (error: PostgrestLikeError): CoinErrorReason | "unknown" => {
  if (error.code !== RAISE_EXCEPTION) return "unknown";
  return COIN_ERROR_REASONS.find((reason) => reason === error.message) ?? "unknown";
};

const toError = (step: string, error: PostgrestLikeError): CoinLedgerError =>
  new CoinLedgerError(step, reasonOf(error), error.message, error.code ?? null);

const coins = (allowZero: boolean) => z.number().int().min(allowZero ? 0 : 1);

export type HoldResult = { ok: true; ledgerId: number } | { ok: false; reason: "insufficient_coins" };

// Reserves coins for a job (−hold). super_admin skips the balance check. Idempotent per job: a repeat
// call returns the existing hold. Short balance → { ok: false }; anything else throws CoinLedgerError.
export const holdCoins = async (
  client: DbClient,
  input: { ownerId: string; jobId: string; coins: number },
): Promise<HoldResult> => {
  const valid = z.object({ ownerId: z.uuid(), jobId: z.uuid(), coins: coins(false) }).parse(input);
  const { data, error } = await client.rpc("coin_hold", {
    p_owner: valid.ownerId,
    p_job: valid.jobId,
    p_coins: valid.coins,
  });
  if (error) {
    const failure = toError("coin_hold", error);
    if (failure.reason === "insufficient_coins") return { ok: false, reason: "insufficient_coins" };
    throw failure;
  }
  return { ok: true, ledgerId: data };
};

// Settles a held job: −charge(actual) + release(hold), net −actual. `settled: false` means the job
// was already settled (a retry) and nothing was written. No hold → CoinLedgerError("no_hold").
export const chargeCoins = async (
  client: DbClient,
  input: { jobId: string; coins: number },
): Promise<{ settled: boolean }> => {
  const valid = z.object({ jobId: z.uuid(), coins: coins(true) }).parse(input);
  const { data, error } = await client.rpc("coin_charge", { p_job: valid.jobId, p_coins: valid.coins });
  if (error) throw toError("coin_charge", error);
  return { settled: data };
};

// Returns a failed job's hold. `released: false` when there was no hold or it was already settled.
export const releaseCoins = async (client: DbClient, jobId: string): Promise<{ released: boolean }> => {
  const valid = z.uuid().parse(jobId);
  const { data, error } = await client.rpc("coin_release", { p_job: valid });
  if (error) throw toError("coin_release", error);
  return { released: data };
};

// Adds free coins (+grant), e.g. a starter balance. Service role only.
export const grantCoins = async (
  client: DbClient,
  input: { ownerId: string; coins: number; note?: string },
): Promise<{ ledgerId: number }> => {
  const valid = z.object({ ownerId: z.uuid(), coins: coins(false), note: z.string().max(500).optional() }).parse(input);
  const { data, error } = await client.rpc("coin_grant", {
    p_owner: valid.ownerId,
    p_coins: valid.coins,
    ...(valid.note ? { p_note: valid.note } : {}),
  });
  if (error) throw toError("coin_grant", error);
  return { ledgerId: data };
};

// Current balance from the coin_balances view; 0 for an owner with no ledger rows (or none visible).
export const getCoinBalance = async (client: DbClient, ownerId: string): Promise<number> => {
  const valid = z.uuid().parse(ownerId);
  const { data, error } = await client.from("coin_balances").select("balance").eq("owner_id", valid).maybeSingle();
  if (error) throw toError("getCoinBalance", error);
  return data?.balance ?? 0;
};
