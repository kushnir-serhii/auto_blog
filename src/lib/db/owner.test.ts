import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { brandFormSchema, MANUAL_PLACEHOLDER_CRON, sourcesSchema } from "@/features/brands/schemas";
import { MODULE_KEYS, SEED_BRANDS, SEED_SCHEDULE_CRON, ensureOwner } from "@/lib/db/owner";
import { createLocalServiceClient, getLocalDbConfig, isLocalDbReachable } from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";

// Seed data checks run everywhere. `pnpm db:owner` logic runs against the local Supabase stack and
// is skipped when it isn't reachable.

describe("seed data", () => {
  it("uses the manual placeholder cron from the brands schemas", () => {
    expect(SEED_SCHEDULE_CRON).toBe(MANUAL_PLACEHOLDER_CRON);
  });

  it.each(SEED_BRANDS.map((brand) => [brand.name, brand] as const))("%s passes the shared brand and sources schemas", (_, brand) => {
    const form = brandFormSchema.safeParse({
      name: brand.name,
      nichePrompt: brand.niche_prompt,
      voicePrompt: brand.voice_prompt,
      languages: brand.languages,
    });
    expect(form.success).toBe(true);

    const sources = sourcesSchema.safeParse(brand.sources);
    expect(sources.success).toBe(true);
  });

  it("has no placeholder prompts left", () => {
    for (const brand of SEED_BRANDS) {
      expect(brand.niche_prompt).not.toMatch(/placeholder/i);
      expect(brand.voice_prompt).not.toMatch(/placeholder/i);
    }
  });
});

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
    // Cascades to the profile, brands, brand_modules and scout_schedules.
    if (userId) await service.auth.admin.deleteUser(userId);
  });

  const brandIdByName = async (name: string): Promise<string> => {
    const row = await service.from("brands").select("id").eq("owner_id", userId!).eq("name", name).single();
    if (!row.data) throw new Error(`brand "${name}" not found`);
    return row.data.id;
  };

  it("creates a confirmed super_admin owner with both seed brands, real prompts and inactive schedules", async () => {
    const result = await ensureOwner(service, email);
    userId = result.userId;

    expect(result.email).toBe(email.toLowerCase());
    expect(result.userCreated).toBe(true);
    expect(result.previousRole).toBe("user");
    expect(result.brands.map((brand) => [brand.name, brand.created, brand.modulesAdded, brand.scheduleAdded])).toEqual(
      SEED_BRANDS.map((brand) => [brand.name, true, MODULE_KEYS.length, true]),
    );

    const user = await service.auth.admin.getUserById(result.userId);
    expect(user.data.user?.email_confirmed_at).toBeTruthy();

    const profile = await service.from("profiles").select("role").eq("id", result.userId).single();
    expect(profile.data?.role).toBe("super_admin");

    const brands = await service
      .from("brands")
      .select("id, name, languages, niche_prompt, voice_prompt, brand_modules(module, enabled)")
      .eq("owner_id", result.userId)
      .order("name");
    expect(brands.error).toBeNull();
    expect(brands.data?.map((brand) => brand.name)).toEqual(["Calmisu", "Freelancer Instagram"]);

    const schedules = await service
      .from("scout_schedules")
      .select("brand_id, cron, active, sources")
      .in("brand_id", (brands.data ?? []).map((brand) => brand.id));
    expect(schedules.error).toBeNull();
    expect(schedules.data).toHaveLength(SEED_BRANDS.length);

    for (const seed of SEED_BRANDS) {
      const brand = brands.data?.find((row) => row.name === seed.name);
      expect(brand).toBeDefined();
      expect(brand?.languages).toEqual(seed.languages);
      expect(brand?.niche_prompt).toBe(seed.niche_prompt);
      expect(brand?.voice_prompt).toBe(seed.voice_prompt);
      expect(brand?.brand_modules.map((row) => row.module).sort()).toEqual([...MODULE_KEYS].sort());
      expect(brand?.brand_modules.every((row) => !row.enabled)).toBe(true);

      const schedule = schedules.data?.find((row) => row.brand_id === brand?.id);
      expect(schedule?.active).toBe(false);
      expect(schedule?.cron).toBe(SEED_SCHEDULE_CRON);
      expect(schedule?.sources).toEqual(seed.sources);
    }
  });

  it("is idempotent: a second run changes nothing and keeps owner edits", async () => {
    expect(userId).toBeDefined();
    const calmisuId = await brandIdByName("Calmisu");

    // Owner edits between runs: a module, the prompt and the schedule must all survive.
    await service.from("brand_modules").update({ enabled: true }).eq("brand_id", calmisuId).eq("module", "blog_writer");
    await service.from("brands").update({ niche_prompt: "Edited by the owner." }).eq("id", calmisuId);
    await service
      .from("scout_schedules")
      .update({ active: true, cron: "0 */6 * * *", sources: { rss: [], subreddits: ["Anxiety"], queries: [] } })
      .eq("brand_id", calmisuId);

    const again = await ensureOwner(service, email);
    expect(again.userId).toBe(userId);
    expect(again.userCreated).toBe(false);
    expect(again.previousRole).toBe("super_admin");
    expect(again.brands.every((brand) => !brand.created && brand.modulesAdded === 0 && !brand.scheduleAdded)).toBe(true);

    const brandCount = await service.from("brands").select("id", { count: "exact", head: true }).eq("owner_id", userId!);
    expect(brandCount.count).toBe(SEED_BRANDS.length);

    const edited = await service
      .from("brand_modules")
      .select("enabled")
      .eq("brand_id", calmisuId)
      .eq("module", "blog_writer")
      .single();
    expect(edited.data?.enabled).toBe(true);

    const editedBrand = await service.from("brands").select("niche_prompt").eq("id", calmisuId).single();
    expect(editedBrand.data?.niche_prompt).toBe("Edited by the owner.");

    const editedSchedule = await service
      .from("scout_schedules")
      .select("active, cron, sources")
      .eq("brand_id", calmisuId)
      .single();
    expect(editedSchedule.data).toEqual({ active: true, cron: "0 */6 * * *", sources: { rss: [], subreddits: ["Anxiety"], queries: [] } });
  });

  it("adds a missing schedule to an existing brand without touching its prompts", async () => {
    expect(userId).toBeDefined();
    const freelancerId = await brandIdByName("Freelancer Instagram");
    await service.from("scout_schedules").delete().eq("brand_id", freelancerId);

    const result = await ensureOwner(service, email);
    const freelancer = result.brands.find((brand) => brand.name === "Freelancer Instagram");
    expect(freelancer).toMatchObject({ created: false, scheduleAdded: true });
    expect(result.brands.find((brand) => brand.name === "Calmisu")?.scheduleAdded).toBe(false);

    const schedule = await service.from("scout_schedules").select("active, cron, sources").eq("brand_id", freelancerId).single();
    expect(schedule.data?.active).toBe(false);
    expect(schedule.data?.sources).toEqual(SEED_BRANDS.find((brand) => brand.name === "Freelancer Instagram")?.sources);

    const brand = await service.from("brands").select("niche_prompt").eq("id", freelancerId).single();
    expect(brand.data?.niche_prompt).toBe(SEED_BRANDS.find((seed) => seed.name === "Freelancer Instagram")?.niche_prompt);
  });
});
