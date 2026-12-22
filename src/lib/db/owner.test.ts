import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MODULE_KEYS, SEED_BRANDS, ensureOwner } from "@/lib/db/owner";
import { createLocalServiceClient, getLocalDbConfig, isLocalDbReachable } from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";

// `pnpm db:owner` logic against the local Supabase stack; skipped when it isn't reachable.

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("ensureOwner (local DB)", () => {
  let service: LocalDbClient;
  const email = `Owner-${randomUUID()}@Example.test`;
  let userId: string | undefined;

  beforeAll(() => {
    service = createLocalServiceClient(config);
  });

  afterAll(async () => {
    // Cascades to the profile, brands and brand_modules.
    if (userId) await service.auth.admin.deleteUser(userId);
  });

  it("creates a confirmed super_admin owner with both seed brands and all modules off", async () => {
    const result = await ensureOwner(service, email);
    userId = result.userId;

    expect(result.email).toBe(email.toLowerCase());
    expect(result.userCreated).toBe(true);
    expect(result.previousRole).toBe("user");
    expect(result.brands.map((brand) => [brand.name, brand.created, brand.modulesAdded])).toEqual(
      SEED_BRANDS.map((brand) => [brand.name, true, MODULE_KEYS.length]),
    );

    const user = await service.auth.admin.getUserById(result.userId);
    expect(user.data.user?.email_confirmed_at).toBeTruthy();

    const profile = await service.from("profiles").select("role").eq("id", result.userId).single();
    expect(profile.data?.role).toBe("super_admin");

    const brands = await service
      .from("brands")
      .select("name, languages, niche_prompt, brand_modules(module, enabled)")
      .eq("owner_id", result.userId)
      .order("name");
    expect(brands.error).toBeNull();
    expect(brands.data?.map((brand) => [brand.name, brand.languages])).toEqual([
      ["Calmisu", ["en"]],
      ["Freelancer Instagram", ["en", "uk"]],
    ]);
    for (const brand of brands.data ?? []) {
      expect(brand.niche_prompt.length).toBeGreaterThan(0);
      expect(brand.brand_modules.map((row) => row.module).sort()).toEqual([...MODULE_KEYS].sort());
      expect(brand.brand_modules.every((row) => !row.enabled)).toBe(true);
    }
  });

  it("is idempotent: a second run changes nothing and keeps edits", async () => {
    expect(userId).toBeDefined();
    // An owner edit between runs must survive.
    const calmisu = await service.from("brands").select("id").eq("owner_id", userId!).eq("name", "Calmisu").single();
    await service.from("brand_modules").update({ enabled: true }).eq("brand_id", calmisu.data!.id).eq("module", "blog_writer");

    const again = await ensureOwner(service, email);
    expect(again.userId).toBe(userId);
    expect(again.userCreated).toBe(false);
    expect(again.previousRole).toBe("super_admin");
    expect(again.brands.every((brand) => !brand.created && brand.modulesAdded === 0)).toBe(true);

    const brandCount = await service.from("brands").select("id", { count: "exact", head: true }).eq("owner_id", userId!);
    expect(brandCount.count).toBe(SEED_BRANDS.length);

    const edited = await service
      .from("brand_modules")
      .select("enabled")
      .eq("brand_id", calmisu.data!.id)
      .eq("module", "blog_writer")
      .single();
    expect(edited.data?.enabled).toBe(true);
  });
});
