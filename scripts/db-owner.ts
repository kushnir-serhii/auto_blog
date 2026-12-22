// pnpm db:owner <email>: local only. Creates the owner auth user if missing (email confirmed),
// sets profiles.role = 'super_admin' and adds the seed brands (Calmisu, Freelancer Instagram) with
// every module off and an inactive scout schedule with default sources. Safe to run again: existing
// prompts, schedules and modules are never overwritten. Run by Node's built-in type stripping (no tsx), so imports
// are relative with a .ts extension.
//
// Connection: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) + SUPABASE_SERVICE_ROLE_KEY when set,
// otherwise `supabase status -o env` of the local stack. Non-loopback URLs are refused.

import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { assertLocalUrl } from "../src/lib/db/local-guard.ts";
import { ensureOwner } from "../src/lib/db/owner.ts";
import type { Database } from "../src/lib/supabase/database.types.ts";

type Connection = { url: string; serviceRoleKey: string };

const readEnvConnection = (): Connection | null => {
  const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && serviceRoleKey ? { url, serviceRoleKey } : null;
};

// Parses `KEY="value"` lines printed by `supabase status -o env`.
const readStatusConnection = (): Connection => {
  let output: string;
  try {
    output = execSync("pnpm exec supabase status -o env", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 30_000,
    });
  } catch {
    throw new Error("Local Supabase is not running. Start it with `pnpm db:start`.");
  }
  const values = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const match = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim());
    if (match?.[1] && match[2] !== undefined) values.set(match[1], match[2]);
  }
  const url = values.get("API_URL");
  const serviceRoleKey = values.get("SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) throw new Error("`supabase status -o env` printed no API_URL / SERVICE_ROLE_KEY.");
  return { url, serviceRoleKey };
};

const main = async (): Promise<void> => {
  const email = z.email().safeParse(process.argv[2]?.trim());
  if (!email.success) {
    console.error("Usage: pnpm db:owner <email>");
    process.exitCode = 1;
    return;
  }

  const connection = readEnvConnection() ?? readStatusConnection();
  assertLocalUrl(connection.url);

  const client = createClient<Database>(connection.url, connection.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const result = await ensureOwner(client, email.data);

  console.log(`Supabase: ${connection.url}`);
  console.log(`Owner ${result.email} (${result.userId}): ${result.userCreated ? "created (email confirmed)" : "already existed"}`);
  console.log(
    result.previousRole === "super_admin"
      ? "Role: already super_admin"
      : `Role: ${result.previousRole ?? "none"} -> super_admin`,
  );
  for (const brand of result.brands) {
    const modules = brand.modulesAdded > 0 ? `${brand.modulesAdded} modules added (off)` : "modules already present";
    const schedule = brand.scheduleAdded ? "schedule added (inactive)" : "schedule already present";
    console.log(
      `Brand "${brand.name}" (${brand.id}): ${brand.created ? "created" : "already existed"}, ${modules}, ${schedule}`,
    );
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
