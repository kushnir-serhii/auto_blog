import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  brandFormSchema,
  countSources,
  cronToPreset,
  readStoredSources,
  scheduleFormSchema,
  scheduleFormToRow,
  scheduleToPreset,
  toBrandLanguages,
  toFieldIssues,
} from "@/features/brands/schemas";
import type {
  BrandFormInput,
  BrandLanguage,
  CadencePreset,
  FieldIssue,
  RunningCadencePreset,
  ScheduleFormInput,
  Sources,
} from "@/features/brands/schemas";
import { blogWriterConfigSchema, readBlogWriterConfig, toStoredBlogWriterConfig } from "@/features/blog/config";
import type { BlogWriterConfig, BlogWriterConfigInput } from "@/features/blog/config";
import { DEDUPE_STRATEGY_IDS, DEFAULT_DEDUPE_STRATEGY } from "@/features/scout/strategies";
import type { DedupeStrategyId } from "@/features/scout/strategies";
import { DEFAULT_TIME_ZONE, effectiveRunHour } from "@/features/scout/schedule-time";
import { getCurrentUser } from "@/lib/auth/current-user";
import { MODULE_KEYS } from "@/lib/db/owner";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

// Brands, their modules and scout schedule for the signed-in owner (brands pages, 003).
// The exported actions use the cookie-bound server client, so RLS applies; rows are still filtered by
// owner_id because admin / super_admin can read every owner's brands. Reads cookies: call only inside
// <Suspense> or from server actions.
// The `...For(client, ownerId, ...)` cores take the client explicitly so the local DB tests can run
// them as real signed-in users.

type DbClient = SupabaseClient<Database>;
type BrandRow = Database["public"]["Tables"]["brands"]["Row"];
export type ModuleKey = Database["public"]["Enums"]["module_key"];

export type BrandResult<T> =
  | ({ status: "ok" } & T)
  | { status: "not_configured" }
  | { status: "not_found" }
  | { status: "error"; message: string; issues?: FieldIssue[] };

// Results the cores return (not_configured comes only from the cookie-bound wrappers).
type CoreResult<T> = Exclude<BrandResult<T>, { status: "not_configured" }>;

export type ScheduleSummary = {
  // Effective preset: "manual" when inactive; null when active with a cron that isn't a preset.
  preset: CadencePreset | null;
  // Preset of the stored cron regardless of `active` (kept while a schedule is switched off).
  cronPreset: RunningCadencePreset | null;
  active: boolean;
  sourceCount: number;
  // Hour of the (first) run in `timezone`: `run_hour`, or from the stored cron for rows saved before
  // 004 (UTC). null when the cron isn't a known cadence.
  runHour: number | null;
  // IANA zone of the run hour (UTC for rows saved before 004).
  timezone: string;
  dedupe: DedupeStrategyId;
};

export type BrandSummary = Pick<BrandRow, "id" | "name"> & {
  nichePrompt: string;
  voicePrompt: string | null;
  languages: BrandLanguage[];
  createdAt: string;
};

export type BrandListItem = BrandSummary & {
  enabledModules: ModuleKey[];
  // null for a brand without a schedule row (e.g. seeded before 003).
  schedule: ScheduleSummary | null;
};

export type BrandModule = { module: ModuleKey; enabled: boolean };

export type BrandSchedule = ScheduleSummary & {
  cron: string;
  sources: Sources;
  // The `run_hour` column as stored: null = never saved with a run time (pre-004 or new brand).
  storedRunHour: number | null;
};

// The blog_writer module's settings (007). `saved` = false: never saved, the Calmisu defaults show.
export type BlogWriterSettings = { config: BlogWriterConfig; saved: boolean };

export type BrandDetail = BrandSummary & {
  // Every module in MODULE_KEYS order; a missing row reads as off.
  modules: BrandModule[];
  schedule: BrandSchedule | null;
  blogWriter: BlogWriterSettings;
};

const NOT_SIGNED_IN = "You're signed out. Sign in again to manage brands.";
const LOAD_FAILED = "Couldn't load brands. Check the connection and try again.";
const LOAD_ONE_FAILED = "Couldn't load this brand. Check the connection and try again.";
const CREATE_FAILED = "Couldn't create the brand. Try again.";
const UPDATE_FAILED = "Couldn't save the brand. Try again.";
const DELETE_FAILED = "Couldn't delete the brand. Try again.";
const MODULE_FAILED = "Couldn't change the module. Try again.";
const SCHEDULE_FAILED = "Couldn't save the schedule. Try again.";
const MODULE_CONFIG_FAILED = "Couldn't save the module settings. Try again.";
const INVALID_INPUT = "Some fields need fixing.";

const BRAND_COLUMNS = "id, name, niche_prompt, voice_prompt, languages, created_at";
const SCHEDULE_COLUMNS = "cron, active, sources, run_hour, timezone, dedupe";
const BRAND_WITH_CHILDREN = `${BRAND_COLUMNS}, brand_modules(module, enabled, config), scout_schedules(${SCHEDULE_COLUMNS})`;

const idSchema = z.uuid();
const moduleSchema = z.object({ module: z.enum(MODULE_KEYS), enabled: z.boolean() });

type ScheduleColumns = {
  cron: string;
  active: boolean;
  sources: unknown;
  run_hour: number | null;
  timezone: string;
  dedupe: string;
};

// `dedupe` is a text column with a check constraint; an unknown value reads as the default.
const dedupeSchema = z.enum(DEDUPE_STRATEGY_IDS).catch(DEFAULT_DEDUPE_STRATEGY);

const toScheduleSummary = (row: ScheduleColumns, sources: Sources): ScheduleSummary => ({
  preset: scheduleToPreset(row),
  cronPreset: cronToPreset(row.cron),
  active: row.active,
  sourceCount: countSources(sources),
  runHour: effectiveRunHour({ cron: row.cron, runHour: row.run_hour }),
  timezone: row.timezone.trim() || DEFAULT_TIME_ZONE,
  dedupe: dedupeSchema.parse(row.dedupe),
});

const toSchedule = (row: ScheduleColumns): BrandSchedule => {
  const sources = readStoredSources(row.sources);
  return { ...toScheduleSummary(row, sources), cron: row.cron, sources, storedRunHour: row.run_hour };
};

const toBrandSummary = (row: Pick<BrandRow, "id" | "name" | "niche_prompt" | "voice_prompt" | "languages" | "created_at">): BrandSummary => ({
  id: row.id,
  name: row.name,
  nichePrompt: row.niche_prompt,
  voicePrompt: row.voice_prompt,
  languages: toBrandLanguages(row.languages),
  createdAt: row.created_at,
});

const toModules = (rows: ReadonlyArray<BrandModule>): BrandModule[] =>
  MODULE_KEYS.map((module) => ({ module, enabled: rows.some((row) => row.module === module && row.enabled) }));

const toBlogWriterSettings = (rows: ReadonlyArray<{ module: ModuleKey; config: unknown }>): BlogWriterSettings =>
  readBlogWriterConfig(rows.find((row) => row.module === "blog_writer")?.config ?? {});

const invalid = (error: z.ZodError): CoreResult<never> => {
  const issues = toFieldIssues(error);
  return { status: "error", message: issues[0]?.message ?? INVALID_INPUT, issues };
};

// Unexpected failures are logged (message only, no row data) and turned into a readable message.
const guard = async <T>(step: string, message: string, run: () => Promise<CoreResult<T>>): Promise<CoreResult<T>> => {
  try {
    return await run();
  } catch (error) {
    console.error(`${step} failed:`, error instanceof Error ? error.message : "unknown error");
    return { status: "error", message };
  }
};

const ownsBrand = async (client: DbClient, ownerId: string, brandId: string): Promise<boolean> => {
  const { data, error } = await client
    .from("brands")
    .select("id")
    .eq("id", brandId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
};

// Cores -------------------------------------------------------------------------------------------------

export const listBrandsFor = (client: DbClient, ownerId: string): Promise<CoreResult<{ brands: BrandListItem[] }>> =>
  guard<{ brands: BrandListItem[] }>("listBrands", LOAD_FAILED, async () => {
    const { data, error } = await client
      .from("brands")
      .select(BRAND_WITH_CHILDREN)
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw new Error(error.message);

    const brands = data.map(
      (row): BrandListItem => ({
        ...toBrandSummary(row),
        enabledModules: toModules(row.brand_modules)
          .filter((item) => item.enabled)
          .map((item) => item.module),
        schedule: row.scout_schedules
          ? toScheduleSummary(row.scout_schedules, readStoredSources(row.scout_schedules.sources))
          : null,
      }),
    );
    return { status: "ok", brands };
  });

export const getBrandFor = (client: DbClient, ownerId: string, id: string): Promise<CoreResult<{ brand: BrandDetail }>> => {
  if (!idSchema.safeParse(id).success) return Promise.resolve({ status: "not_found" });
  return guard<{ brand: BrandDetail }>("getBrand", LOAD_ONE_FAILED, async () => {
    const { data, error } = await client
      .from("brands")
      .select(BRAND_WITH_CHILDREN)
      .eq("id", id)
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { status: "not_found" };

    const brand: BrandDetail = {
      ...toBrandSummary(data),
      modules: toModules(data.brand_modules),
      schedule: data.scout_schedules ? toSchedule(data.scout_schedules) : null,
      blogWriter: toBlogWriterSettings(data.brand_modules),
    };
    return { status: "ok", brand };
  });
};

// One RPC (create_brand, SECURITY INVOKER) inserts the brand, all modules off and an inactive empty
// schedule in a single transaction, so a failure never leaves half a brand behind. The function sets
// owner_id = auth.uid(), so it takes no ownerId.
export const createBrandFor = (client: DbClient, input: BrandFormInput): Promise<CoreResult<{ id: string }>> => {
  const parsed = brandFormSchema.safeParse(input);
  if (!parsed.success) return Promise.resolve(invalid(parsed.error));
  const form = parsed.data;
  return guard<{ id: string }>("createBrand", CREATE_FAILED, async () => {
    const { data, error } = await client.rpc("create_brand", {
      p_name: form.name,
      p_niche_prompt: form.nichePrompt,
      // The function stores a blank voice prompt as null (generated Args don't allow null).
      p_voice_prompt: form.voicePrompt ?? "",
      p_languages: form.languages,
    });
    if (error) throw new Error(error.message);
    return { status: "ok", id: data };
  });
};

export const updateBrandFor = (
  client: DbClient,
  ownerId: string,
  id: string,
  input: BrandFormInput,
): Promise<CoreResult<{ brand: BrandSummary }>> => {
  const parsed = brandFormSchema.safeParse(input);
  if (!parsed.success) return Promise.resolve(invalid(parsed.error));
  if (!idSchema.safeParse(id).success) return Promise.resolve({ status: "not_found" });
  const form = parsed.data;
  return guard<{ brand: BrandSummary }>("updateBrand", UPDATE_FAILED, async () => {
    const { data, error } = await client
      .from("brands")
      .update({
        name: form.name,
        niche_prompt: form.nichePrompt,
        voice_prompt: form.voicePrompt,
        languages: form.languages,
      })
      .eq("id", id)
      .eq("owner_id", ownerId)
      .select(BRAND_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { status: "not_found" };
    return { status: "ok", brand: toBrandSummary(data) };
  });
};

// Deleting a brand cascades to its modules, schedule, topics and drafts.
export const deleteBrandFor = (client: DbClient, ownerId: string, id: string): Promise<CoreResult<{ id: string }>> => {
  if (!idSchema.safeParse(id).success) return Promise.resolve({ status: "not_found" });
  return guard<{ id: string }>("deleteBrand", DELETE_FAILED, async () => {
    const { data, error } = await client
      .from("brands")
      .delete()
      .eq("id", id)
      .eq("owner_id", ownerId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { status: "not_found" };
    return { status: "ok", id: data.id };
  });
};

export const setModuleEnabledFor = (
  client: DbClient,
  ownerId: string,
  brandId: string,
  module: ModuleKey,
  enabled: boolean,
): Promise<CoreResult<{ module: BrandModule }>> => {
  const parsed = moduleSchema.safeParse({ module, enabled });
  if (!parsed.success) return Promise.resolve(invalid(parsed.error));
  if (!idSchema.safeParse(brandId).success) return Promise.resolve({ status: "not_found" });
  return guard<{ module: BrandModule }>("setModuleEnabled", MODULE_FAILED, async () => {
    if (!(await ownsBrand(client, ownerId, brandId))) return { status: "not_found" };
    // Upsert so a brand missing a module row still gets one; `config` is left as it is.
    const { data, error } = await client
      .from("brand_modules")
      .upsert({ brand_id: brandId, ...parsed.data }, { onConflict: "brand_id,module" })
      .select("module, enabled")
      .single();
    if (error) throw new Error(error.message);
    return { status: "ok", module: data };
  });
};

export const saveScheduleFor = (
  client: DbClient,
  ownerId: string,
  brandId: string,
  input: ScheduleFormInput,
): Promise<CoreResult<{ schedule: BrandSchedule }>> => {
  const parsed = scheduleFormSchema.safeParse(input);
  if (!parsed.success) return Promise.resolve(invalid(parsed.error));
  if (!idSchema.safeParse(brandId).success) return Promise.resolve({ status: "not_found" });
  const row = scheduleFormToRow(parsed.data);
  return guard<{ schedule: BrandSchedule }>("saveSchedule", SCHEDULE_FAILED, async () => {
    if (!(await ownsBrand(client, ownerId, brandId))) return { status: "not_found" };
    const { data, error } = await client
      .from("scout_schedules")
      .upsert({ brand_id: brandId, ...row }, { onConflict: "brand_id" })
      .select(SCHEDULE_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return { status: "ok", schedule: toSchedule(data) };
  });
};

// The blog_writer module's settings for one of the owner's brands (defaults until saved).
export const getBlogWriterConfigFor = (
  client: DbClient,
  ownerId: string,
  brandId: string,
): Promise<CoreResult<BlogWriterSettings>> => {
  if (!idSchema.safeParse(brandId).success) return Promise.resolve({ status: "not_found" });
  return guard<BlogWriterSettings>("getBlogWriterConfig", LOAD_ONE_FAILED, async () => {
    if (!(await ownsBrand(client, ownerId, brandId))) return { status: "not_found" };
    const { data, error } = await client
      .from("brand_modules")
      .select("config")
      .eq("brand_id", brandId)
      .eq("module", "blog_writer")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { status: "ok", ...readBlogWriterConfig(data?.config ?? {}) };
  });
};

// Validates and saves the blog_writer settings. Upserts the module row (a brand missing it gets one,
// off); `enabled` is left as it is. A stored `language` the form doesn't send is kept.
export const saveBlogWriterConfigFor = (
  client: DbClient,
  ownerId: string,
  brandId: string,
  input: BlogWriterConfigInput,
): Promise<CoreResult<BlogWriterSettings>> => {
  const parsed = blogWriterConfigSchema.safeParse(input);
  if (!parsed.success) return Promise.resolve(invalid(parsed.error));
  if (!idSchema.safeParse(brandId).success) return Promise.resolve({ status: "not_found" });
  return guard<BlogWriterSettings>("saveBlogWriterConfig", MODULE_CONFIG_FAILED, async () => {
    if (!(await ownsBrand(client, ownerId, brandId))) return { status: "not_found" };
    const current = await client
      .from("brand_modules")
      .select("config")
      .eq("brand_id", brandId)
      .eq("module", "blog_writer")
      .maybeSingle();
    if (current.error) throw new Error(current.error.message);
    const stored = readBlogWriterConfig(current.data?.config ?? {});
    const language = parsed.data.language ?? (stored.saved ? stored.config.language : undefined);
    const next: BlogWriterConfig = { ...parsed.data, ...(language ? { language } : {}) };

    const { data, error } = await client
      .from("brand_modules")
      .upsert({ brand_id: brandId, module: "blog_writer", config: toStoredBlogWriterConfig(next) }, { onConflict: "brand_id,module" })
      .select("config")
      .single();
    if (error) throw new Error(error.message);
    return { status: "ok", ...readBlogWriterConfig(data.config) };
  });
};

// Cookie-bound actions ------------------------------------------------------------------------------------

type Context = { status: "ok"; client: DbClient; ownerId: string } | { status: "not_configured" } | { status: "error"; message: string };

// Request-time APIs (cookies, connection) run outside the cores' try so Next's prerender signals pass through.
const getContext = async (): Promise<Context> => {
  const client = await createSupabaseServerClient();
  if (!client) return { status: "not_configured" };
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: NOT_SIGNED_IN };
  return { status: "ok", client, ownerId: user.id };
};

const withContext = async <T>(run: (client: DbClient, ownerId: string) => Promise<CoreResult<T>>): Promise<BrandResult<T>> => {
  const context = await getContext();
  if (context.status !== "ok") return context;
  return run(context.client, context.ownerId);
};

export const listBrands = (): Promise<BrandResult<{ brands: BrandListItem[] }>> => withContext(listBrandsFor);

export const getBrand = (id: string): Promise<BrandResult<{ brand: BrandDetail }>> =>
  withContext((client, ownerId) => getBrandFor(client, ownerId, id));

export const createBrand = (input: BrandFormInput): Promise<BrandResult<{ id: string }>> =>
  withContext((client) => createBrandFor(client, input));

export const updateBrand = (id: string, input: BrandFormInput): Promise<BrandResult<{ brand: BrandSummary }>> =>
  withContext((client, ownerId) => updateBrandFor(client, ownerId, id, input));

export const deleteBrand = (id: string): Promise<BrandResult<{ id: string }>> =>
  withContext((client, ownerId) => deleteBrandFor(client, ownerId, id));

export const setModuleEnabled = (
  brandId: string,
  module: ModuleKey,
  enabled: boolean,
): Promise<BrandResult<{ module: BrandModule }>> =>
  withContext((client, ownerId) => setModuleEnabledFor(client, ownerId, brandId, module, enabled));

export const saveSchedule = (brandId: string, input: ScheduleFormInput): Promise<BrandResult<{ schedule: BrandSchedule }>> =>
  withContext((client, ownerId) => saveScheduleFor(client, ownerId, brandId, input));

export const getBlogWriterConfig = (brandId: string): Promise<BrandResult<BlogWriterSettings>> =>
  withContext((client, ownerId) => getBlogWriterConfigFor(client, ownerId, brandId));

export const saveBlogWriterConfig = (brandId: string, input: BlogWriterConfigInput): Promise<BrandResult<BlogWriterSettings>> =>
  withContext((client, ownerId) => saveBlogWriterConfigFor(client, ownerId, brandId, input));
