import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MODULE_KEYS } from "@/lib/db/owner";
import {
  createLocalAnonClient,
  createLocalServiceClient,
  getLocalDbConfig,
  isLocalDbReachable,
} from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";

// `server-only` throws outside the react-server condition; Vitest runs plain Node.
vi.mock("server-only", () => ({}));
// No Supabase env in tests: the cookie-bound actions report "not configured".
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => null }));

const {
  createBrand,
  createBrandFor,
  deleteBrandFor,
  getBlogWriterConfig,
  getBlogWriterConfigFor,
  getBrandFor,
  listBrands,
  listBrandsFor,
  saveBlogWriterConfigFor,
  saveScheduleFor,
  setModuleEnabledFor,
  updateBrandFor,
} = await import("@/lib/db/brands");

const INSUFFICIENT_PRIVILEGE = "42501";
const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const SETUP_TIMEOUT_MS = 30_000;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

const brandInput = { name: "Test brand", nichePrompt: "Calm self-care ideas", voicePrompt: "", languages: ["en"] };

describe("brands data access without a database", () => {
  const offline = createLocalAnonClient(getLocalDbConfig());

  it("reports not_configured when Supabase env is missing", async () => {
    expect(await listBrands()).toEqual({ status: "not_configured" });
    expect(await createBrand(brandInput)).toEqual({ status: "not_configured" });
    expect(await getBlogWriterConfig(UNKNOWN_ID)).toEqual({ status: "not_configured" });
  });

  it("validates the blog writer settings before touching the database", async () => {
    const result = await saveBlogWriterConfigFor(offline, UNKNOWN_ID, UNKNOWN_ID, {
      repo: "calmisu_landing",
      branch: "main",
      contentDir: "../secrets",
    });
    expect(result).toMatchObject({
      status: "error",
      issues: [
        { path: "repo", message: 'Use the GitHub "owner/name" form, e.g. kushnir-serhii/calmisu_landing.' },
        { path: "contentDir", message: 'Use a path like src/content/blog (letters, numbers, . _ - and /, no "..").' },
      ],
    });
  });

  it("validates input before touching the database", async () => {
    const result = await createBrandFor(offline, { ...brandInput, name: " ", languages: [] });
    expect(result).toEqual({
      status: "error",
      message: "Enter a brand name.",
      issues: [
        { path: "name", message: "Enter a brand name." },
        { path: "languages", message: "Pick at least one language." },
      ],
    });

    const schedule = await saveScheduleFor(offline, UNKNOWN_ID, UNKNOWN_ID, {
      preset: "daily_0700",
      active: true,
      sources: { subreddits: ["r/Anxiety"] },
      runHour: 7,
    });
    expect(schedule.status).toBe("error");
    if (schedule.status === "error") {
      expect(schedule.issues).toEqual([
        { path: "sources.subreddits.0", message: 'Write the subreddit name without "r/" (e.g. "Anxiety").' },
      ]);
    }
  });

  it("treats a malformed id as not found", async () => {
    expect(await getBrandFor(offline, UNKNOWN_ID, "not-a-uuid")).toEqual({ status: "not_found" });
    expect(await deleteBrandFor(offline, UNKNOWN_ID, "not-a-uuid")).toEqual({ status: "not_found" });
  });
});

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("brands on the local DB", () => {
  const service = createLocalServiceClient(config);

  let owner: TestUser | undefined;
  let other: TestUser | undefined;
  let admin: TestUser | undefined;
  let brandId = "";

  const need = (user: TestUser | undefined, label: string): TestUser => {
    if (!user) throw new Error(`${label} not set up`);
    return user;
  };
  const a = () => need(owner, "owner");
  const b = () => need(other, "other owner");
  const adm = () => need(admin, "admin");

  beforeAll(async () => {
    [owner, other, admin] = await Promise.all([
      createTestUser(service, config, "brand-owner"),
      createTestUser(service, config, "brand-other"),
      createTestUser(service, config, "brand-admin"),
    ]);
    const promoted = await service.from("profiles").update({ role: "admin" }).eq("id", adm().id);
    if (promoted.error) throw new Error(`promote admin: ${promoted.error.message}`);

    const created = await createBrandFor(a().client, { ...brandInput, languages: ["uk", "en"] });
    if (created.status !== "ok") throw new Error(`createBrand: ${JSON.stringify(created)}`);
    brandId = created.id;
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await deleteTestUsers(service, [owner, other, admin]);
  }, SETUP_TIMEOUT_MS);

  it("creates a brand with every module off and an inactive, empty schedule", async () => {
    const result = await getBrandFor(a().client, a().id, brandId);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    const { brand } = result;
    expect(brand).toMatchObject({
      id: brandId,
      name: "Test brand",
      nichePrompt: "Calm self-care ideas",
      voicePrompt: null,
      languages: ["en", "uk"],
    });
    expect(brand.modules).toEqual(MODULE_KEYS.map((module) => ({ module, enabled: false })));
    expect(brand.schedule).toEqual({
      preset: "manual",
      cronPreset: "daily_0700",
      active: false,
      sourceCount: 0,
      runHour: 7,
      timezone: "UTC",
      dedupe: "voyage",
      cron: "0 7 * * *",
      sources: { rss: [], subreddits: [], queries: [] },
      storedRunHour: null,
    });

    const rows = await service.from("brand_modules").select("module").eq("brand_id", brandId);
    expect(rows.data).toHaveLength(MODULE_KEYS.length);
  });

  it("lists the owner's brands with module and schedule summary", async () => {
    const result = await listBrandsFor(a().client, a().id);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.brands).toHaveLength(1);
    expect(result.brands[0]).toMatchObject({
      id: brandId,
      enabledModules: [],
      schedule: { preset: "manual", active: false, sourceCount: 0 },
    });
  });

  it("updates the brand, a module and the schedule", async () => {
    const updated = await updateBrandFor(a().client, a().id, brandId, {
      name: "Renamed",
      nichePrompt: "New niche",
      voicePrompt: "Calm voice",
      languages: ["uk"],
    });
    expect(updated).toMatchObject({ status: "ok", brand: { name: "Renamed", voicePrompt: "Calm voice", languages: ["uk"] } });

    const toggled = await setModuleEnabledFor(a().client, a().id, brandId, "blog_writer", true);
    expect(toggled).toEqual({ status: "ok", module: { module: "blog_writer", enabled: true } });

    const saved = await saveScheduleFor(a().client, a().id, brandId, {
      preset: "every_6h",
      active: true,
      sources: { rss: ["https://example.com/feed.xml"], subreddits: ["Anxiety"], queries: ["calm breathing"] },
      runHour: 0,
    });
    expect(saved).toMatchObject({
      status: "ok",
      schedule: { preset: "every_6h", cron: "0 0,6,12,18 * * *", active: true, sourceCount: 3, runHour: 0, timezone: "UTC" },
    });

    const list = await listBrandsFor(a().client, a().id);
    expect(list.status === "ok" ? list.brands[0] : null).toMatchObject({
      name: "Renamed",
      enabledModules: ["blog_writer"],
      schedule: { preset: "every_6h", active: true, sourceCount: 3 },
    });

    const schedules = await service.from("scout_schedules").select("id").eq("brand_id", brandId);
    expect(schedules.data).toHaveLength(1);
  });

  it("hides the brand from another owner and from an admin's own brand list", async () => {
    expect(await getBrandFor(b().client, b().id, brandId)).toEqual({ status: "not_found" });
    const list = await listBrandsFor(b().client, b().id);
    expect(list).toEqual({ status: "ok", brands: [] });

    // Admins can read all rows through RLS, but the data layer only returns their own brands.
    expect(await getBrandFor(adm().client, adm().id, brandId)).toEqual({ status: "not_found" });

    const modules = await b().client.from("brand_modules").select("module").eq("brand_id", brandId);
    expect(modules.data).toEqual([]);
    const schedule = await b().client.from("scout_schedules").select("id").eq("brand_id", brandId);
    expect(schedule.data).toEqual([]);
  });

  it("doesn't let another owner write the brand, its modules or its schedule", async () => {
    expect(await updateBrandFor(b().client, b().id, brandId, brandInput)).toEqual({ status: "not_found" });
    expect(await setModuleEnabledFor(b().client, b().id, brandId, "ig_post", true)).toEqual({ status: "not_found" });
    expect(
      await saveScheduleFor(b().client, b().id, brandId, { preset: "manual", active: false, sources: {} }),
    ).toEqual({ status: "not_found" });
    expect(await deleteBrandFor(b().client, b().id, brandId)).toEqual({ status: "not_found" });

    // Passing the victim's owner id doesn't help: RLS still blocks the rows.
    expect(await getBrandFor(b().client, a().id, brandId)).toEqual({ status: "not_found" });
    expect(await setModuleEnabledFor(b().client, a().id, brandId, "ig_post", true)).toEqual({ status: "not_found" });

    const moduleUpdate = await b()
      .client.from("brand_modules")
      .update({ enabled: true })
      .eq("brand_id", brandId)
      .select("module");
    expect(moduleUpdate.data).toEqual([]);

    const scheduleUpdate = await b()
      .client.from("scout_schedules")
      .update({ active: false })
      .eq("brand_id", brandId)
      .select("id");
    expect(scheduleUpdate.data).toEqual([]);

    const scheduleInsert = await b()
      .client.from("scout_schedules")
      .insert({ brand_id: brandId, cron: "0 7 * * *", sources: {}, active: false });
    expect(scheduleInsert.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

    const after = await getBrandFor(a().client, a().id, brandId);
    expect(after).toMatchObject({
      status: "ok",
      brand: { name: "Renamed", schedule: { active: true, preset: "every_6h" } },
    });
    if (after.status === "ok") {
      expect(after.brand.modules.filter((item) => item.enabled).map((item) => item.module)).toEqual(["blog_writer"]);
    }
  });

  it("round-trips the run time, time zone and duplicate check", async () => {
    const saved = await saveScheduleFor(a().client, a().id, brandId, {
      preset: "every_12h",
      active: true,
      sources: { queries: ["calm breathing"] },
      runHour: 9,
      timezone: "Europe/Kyiv",
      dedupe: "supabase_gte",
    });
    expect(saved).toMatchObject({
      status: "ok",
      schedule: { preset: "every_12h", cron: "0 9,21 * * *", runHour: 9, storedRunHour: 9, timezone: "Europe/Kyiv", dedupe: "supabase_gte" },
    });

    const read = await getBrandFor(a().client, a().id, brandId);
    expect(read.status === "ok" ? read.brand.schedule : null).toMatchObject({
      preset: "every_12h",
      cron: "0 9,21 * * *",
      runHour: 9,
      timezone: "Europe/Kyiv",
      dedupe: "supabase_gte",
    });
    const list = await listBrandsFor(a().client, a().id);
    expect(list.status === "ok" ? list.brands[0]?.schedule : null).toMatchObject({
      preset: "every_12h",
      runHour: 9,
      timezone: "Europe/Kyiv",
      dedupe: "supabase_gte",
    });
    const row = await service.from("scout_schedules").select("cron, run_hour, timezone, dedupe").eq("brand_id", brandId).single();
    expect(row.data).toEqual({ cron: "0 9,21 * * *", run_hour: 9, timezone: "Europe/Kyiv", dedupe: "supabase_gte" });

    // Manual keeps the hour and zone; the cron goes back to the placeholder.
    const manual = await saveScheduleFor(a().client, a().id, brandId, {
      preset: "manual",
      active: false,
      sources: { queries: ["calm breathing"] },
      runHour: 9,
      timezone: "Europe/Kyiv",
      dedupe: "basic",
    });
    expect(manual).toMatchObject({
      status: "ok",
      schedule: { preset: "manual", cron: "0 7 * * *", runHour: 9, timezone: "Europe/Kyiv", dedupe: "basic" },
    });

    const invalid = await saveScheduleFor(a().client, a().id, brandId, {
      preset: "daily_0700",
      active: true,
      sources: { queries: ["calm"] },
      runHour: 9,
      timezone: "Mars/Base",
    });
    expect(invalid).toMatchObject({ status: "error", issues: [{ path: "timezone", message: "Pick a time zone from the list." }] });
  });

  it("allows only one schedule per brand and no blank cron", async () => {
    const second = await service
      .from("scout_schedules")
      .insert({ brand_id: brandId, cron: "0 7 * * *", sources: {}, active: false });
    expect(second.error?.code).toBe(UNIQUE_VIOLATION);

    const blank = await service.from("scout_schedules").update({ cron: "   " }).eq("brand_id", brandId);
    expect(blank.error?.code).toBe(CHECK_VIOLATION);
  });

  it("doesn't let anon call create_brand", async () => {
    const anon = createLocalAnonClient(config);
    const result = await anon.rpc("create_brand", {
      p_name: "x",
      p_niche_prompt: "y",
      p_voice_prompt: "",
      p_languages: ["en"],
    });
    expect(result.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it("reads the blog writer defaults, saves the settings and keeps the switch and language", async () => {
    const defaults = await getBlogWriterConfigFor(a().client, a().id, brandId);
    expect(defaults).toEqual({
      status: "ok",
      saved: false,
      config: {
        repo: "kushnir-serhii/calmisu_landing",
        branch: "main",
        contentDir: "src/content/blog",
        authorName: "Serhii K",
        authorBio: "Notes on anxiety, attention, and calm, practical tools.",
      },
    });

    expect((await setModuleEnabledFor(a().client, a().id, brandId, "blog_writer", true)).status).toBe("ok");
    // A language set elsewhere (not on the form) survives a save.
    await service.from("brand_modules").update({ config: { repo: "a/b", branch: "main", contentDir: "x", language: "uk" } })
      .eq("brand_id", brandId).eq("module", "blog_writer");

    const saved = await saveBlogWriterConfigFor(a().client, a().id, brandId, {
      repo: " kushnir-serhii/calmisu_landing ",
      branch: "main",
      contentDir: "./src/content/blog/",
      authorName: "Serhii K",
      authorBio: "  ",
    });
    expect(saved).toEqual({
      status: "ok",
      saved: true,
      config: { repo: "kushnir-serhii/calmisu_landing", branch: "main", contentDir: "src/content/blog", authorName: "Serhii K", language: "uk" },
    });

    const row = await service.from("brand_modules").select("enabled, config").eq("brand_id", brandId).eq("module", "blog_writer").single();
    expect(row.data).toEqual({
      enabled: true,
      config: { repo: "kushnir-serhii/calmisu_landing", branch: "main", contentDir: "src/content/blog", authorName: "Serhii K", language: "uk" },
    });

    const detail = await getBrandFor(a().client, a().id, brandId);
    expect(detail.status === "ok" ? detail.brand.blogWriter.saved : null).toBe(true);

    // Toggling the module leaves the settings alone.
    await setModuleEnabledFor(a().client, a().id, brandId, "blog_writer", false);
    const after = await getBlogWriterConfigFor(a().client, a().id, brandId);
    expect(after.status === "ok" ? after.config.repo : null).toBe("kushnir-serhii/calmisu_landing");
  });

  it("doesn't let another owner read or save the blog writer settings", async () => {
    expect(await getBlogWriterConfigFor(b().client, b().id, brandId)).toEqual({ status: "not_found" });
    const input = { repo: "evil/repo", branch: "main", contentDir: "posts" };
    expect(await saveBlogWriterConfigFor(b().client, b().id, brandId, input)).toEqual({ status: "not_found" });
    // Straight to the table with B's session: RLS hides the row.
    const direct = await b()
      .client.from("brand_modules")
      .update({ config: input })
      .eq("brand_id", brandId)
      .eq("module", "blog_writer")
      .select("module");
    expect(direct.data).toEqual([]);
    const row = await service.from("brand_modules").select("config").eq("brand_id", brandId).eq("module", "blog_writer").single();
    expect(row.data?.config).toMatchObject({ repo: "kushnir-serhii/calmisu_landing" });
  });

  it("deletes the brand with its modules and schedule", async () => {
    expect(await deleteBrandFor(a().client, a().id, brandId)).toEqual({ status: "ok", id: brandId });
    expect(await getBrandFor(a().client, a().id, brandId)).toEqual({ status: "not_found" });
    expect(await deleteBrandFor(a().client, a().id, brandId)).toEqual({ status: "not_found" });

    const [modules, schedules] = await Promise.all([
      service.from("brand_modules").select("module").eq("brand_id", brandId),
      service.from("scout_schedules").select("id").eq("brand_id", brandId),
    ]);
    expect(modules.data).toEqual([]);
    expect(schedules.data).toEqual([]);
  });
});
