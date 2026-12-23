"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { brandHref } from "@/features/brands/format";
import { SEARCH_MESSAGES } from "@/features/scout/search-now-state";
import type { ScoutRunPollState, StartScoutRunState } from "@/features/scout/search-now-state";
import { startScoutRunFor } from "@/features/scout/start-scout-run";
import { triggerScoutRun } from "@/features/scout/trigger-scout-run";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getScoutRun } from "@/lib/db/scout";
import { getTriggerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Search now (spec 004 slice 7). Thin: the logic lives in startScoutRunFor (start-scout-run.ts).

const NOT_SIGNED_IN = "You're signed out. Sign in again.";
const idSchema = z.uuid();

// `focus` (006): optional owner text for this run only; validated in startScoutRunFor.
export const startScoutRunAction = async (brandId: string, focus?: string): Promise<StartScoutRunState> => {
  if (!idSchema.safeParse(brandId).success) return { status: "error", message: SEARCH_MESSAGES.notFound };
  const client = await createSupabaseServerClient();
  if (!client) return { status: "error", message: SEARCH_MESSAGES.notConfigured };
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: NOT_SIGNED_IN };

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  let useTrigger: boolean;
  try {
    admin = createSupabaseAdminClient();
    useTrigger = getTriggerEnv() !== null;
  } catch (error) {
    console.error("startScoutRun env invalid:", error instanceof Error ? error.message : "unknown error");
    return { status: "error", message: SEARCH_MESSAGES.failed };
  }
  if (!admin) return { status: "error", message: SEARCH_MESSAGES.notConfigured };

  const state = await startScoutRunFor({ user: client, admin }, user.id, brandId, {
    trigger: useTrigger ? triggerScoutRun : undefined,
  }, { focus });
  if (state.status === "finished") revalidatePath(brandHref(brandId));
  return state;
};

// Polled every 2 s by the Search now block while a Trigger.dev run is going.
export const getScoutRunAction = async (brandId: string, jobId: string): Promise<ScoutRunPollState> => {
  if (!idSchema.safeParse(brandId).success || !idSchema.safeParse(jobId).success) {
    return { status: "error", message: SEARCH_MESSAGES.notFound };
  }
  const result = await getScoutRun(brandId, jobId);
  switch (result.status) {
    case "ok":
      return { status: "ok", run: result.run };
    case "not_found":
      return { status: "error", message: SEARCH_MESSAGES.notFound };
    case "not_configured":
      return { status: "error", message: SEARCH_MESSAGES.notConfigured };
    case "error":
      return { status: "error", message: result.message };
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
