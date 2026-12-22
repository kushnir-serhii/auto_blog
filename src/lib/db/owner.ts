import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppRole } from "@/lib/auth/roles";
import type { Database } from "@/lib/supabase/database.types";

// Local owner bootstrap used by `pnpm db:owner` (scripts/db-owner.ts): create the owner auth user,
// promote them to super_admin, add the two seed brands with every module off and an inactive scout
// schedule with default sources. Idempotent: existing rows (prompts, schedules, modules) are never
// overwritten. Type-only imports on purpose: the script runs this file directly with Node type
// stripping, which can't resolve the `@/` alias (type imports are erased). So no runtime imports
// from `@/features/brands/schemas`; the test checks the seed data against it.

type ServiceClient = SupabaseClient<Database>;
type ModuleKey = Database["public"]["Enums"]["module_key"];
type BrandInsert = Database["public"]["Tables"]["brands"]["Insert"];

// Same as MANUAL_PLACEHOLDER_CRON in src/features/brands/schemas.ts (and the create_brand SQL
// function). A "manual" schedule keeps this cron with active = false; owner.test.ts checks they match.
export const SEED_SCHEDULE_CRON = "0 7 * * *";

export const MODULE_KEYS = [
  "deep_research",
  "blog_writer",
  "ig_post",
  "image_gen",
  "video_gen",
  "threads_post",
] as const satisfies readonly ModuleKey[];

// Compile-time check that MODULE_KEYS lists every module_key value.
type MissingModuleKeys = Exclude<ModuleKey, (typeof MODULE_KEYS)[number]>;
const ALL_MODULE_KEYS_LISTED: MissingModuleKeys extends never ? true : never = true;
void ALL_MODULE_KEYS_LISTED;

// Default scout sources, same shape as sourcesSchema (src/features/brands/schemas.ts).
type SeedSources = {
  readonly rss: readonly string[];
  readonly subreddits: readonly string[];
  readonly queries: readonly string[];
};

type SeedBrand = Pick<BrandInsert, "name" | "niche_prompt" | "voice_prompt" | "languages"> & {
  sources: SeedSources;
};

export const SEED_BRANDS = [
  {
    name: "Calmisu",
    languages: ["en"],
    niche_prompt:
      "Calmisu is a calm, practical wellness blog for adults dealing with everyday stress and anxiety. Good topics: simple self-care routines, breathing and grounding exercises, sleep habits, digital wellbeing, mindful breaks at work, journaling prompts, gentle movement, new research on stress explained in plain language, seasonal stressors (holidays, deadlines, travel). Skip: medical diagnoses, medication or supplements advice, therapy replacement claims, crisis or self-harm topics, celebrity gossip, sensational or fear-based news. Every topic must be safe to write about without medical claims.",
    voice_prompt:
      "Warm, calm and plain-spoken. Speak to the reader as 'you', short paragraphs, concrete small steps. No medical claims, no promises of cures; suggest seeing a professional when something sounds serious.",
    sources: {
      rss: [
        "https://www.psychologytoday.com/us/front/feed",
        "https://greatergood.berkeley.edu/site/rss/articles",
        "https://news.google.com/rss/search?q=stress+anxiety+self-care&hl=en-US&gl=US&ceid=US:en",
      ],
      subreddits: ["Anxiety", "selfcare", "Mindfulness"],
      queries: ["new research stress relief habits", "simple anxiety coping techniques"],
    },
  },
  {
    name: "Freelancer Instagram",
    languages: ["en", "uk"],
    niche_prompt:
      "Instagram for a freelance web developer who builds sites, apps and AI workflows for clients. Good topics: practical web dev tips (Next.js, React, TypeScript, Supabase), AI tools and agents that save time in real projects, automation for small businesses, freelancing (pricing, clients, proposals, productivity), before/after of client work, new tool releases worth trying. Skip: hype without a practical takeaway, crypto, drama, generic motivation quotes.",
    voice_prompt:
      "Friendly and practical, first person, like a developer sharing what worked this week. Short captions with one clear takeaway; posts in English and Ukrainian.",
    sources: {
      rss: [
        "https://news.google.com/rss/search?q=AI+tools+developers&hl=en-US&gl=US&ceid=US:en",
        "https://nextjs.org/feed.xml",
        "https://dev.to/feed/tag/webdev",
      ],
      subreddits: ["webdev", "freelance", "nextjs"],
      queries: ["new AI coding tools this week", "freelance web developer tips"],
    },
  },
] as const satisfies readonly SeedBrand[];

export type EnsureOwnerBrand = {
  id: string;
  name: string;
  created: boolean;
  modulesAdded: number;
  // True when this run inserted the brand's scout schedule; false when one already existed.
  scheduleAdded: boolean;
};

export type EnsureOwnerResult = {
  userId: string;
  email: string;
  userCreated: boolean;
  previousRole: AppRole | null;
  brands: EnsureOwnerBrand[];
};

const USERS_PAGE_SIZE = 200;

const fail = (step: string, message: string): never => {
  throw new Error(`db:owner ${step} failed: ${message}`);
};

const findUserIdByEmail = async (client: ServiceClient, email: string): Promise<string | null> => {
  for (let page = 1; ; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: USERS_PAGE_SIZE });
    if (error) return fail("listUsers", error.message);
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < USERS_PAGE_SIZE) return null;
  }
};

const ensureUser = async (client: ServiceClient, email: string): Promise<{ id: string; created: boolean }> => {
  const existing = await findUserIdByEmail(client, email);
  if (existing) return { id: existing, created: false };

  const { data, error } = await client.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) return fail("createUser", error?.message ?? "no user returned");
  return { id: data.user.id, created: true };
};

// Inserts the schedule only when the brand has none (one per brand); an existing schedule keeps its
// cron, sources and active flag.
const ensureSchedule = async (client: ServiceClient, brandId: string, brand: SeedBrand): Promise<boolean> => {
  const schedule = await client
    .from("scout_schedules")
    .upsert(
      {
        brand_id: brandId,
        cron: SEED_SCHEDULE_CRON,
        active: false,
        sources: {
          rss: [...brand.sources.rss],
          subreddits: [...brand.sources.subreddits],
          queries: [...brand.sources.queries],
        },
      },
      { onConflict: "brand_id", ignoreDuplicates: true },
    )
    .select("id");
  if (schedule.error) return fail(`scout_schedules for "${brand.name}"`, schedule.error.message);
  return schedule.data.length > 0;
};

const ensureBrand = async (client: ServiceClient, ownerId: string, brand: SeedBrand): Promise<EnsureOwnerBrand> => {
  const existing = await client
    .from("brands")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("name", brand.name)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (existing.error) return fail(`select brand "${brand.name}"`, existing.error.message);

  let id = existing.data?.id;
  const created = !id;
  if (!id) {
    const inserted = await client
      .from("brands")
      .insert({
        name: brand.name,
        niche_prompt: brand.niche_prompt,
        voice_prompt: brand.voice_prompt,
        languages: [...(brand.languages ?? [])],
        owner_id: ownerId,
      })
      .select("id")
      .single();
    if (inserted.error) return fail(`insert brand "${brand.name}"`, inserted.error.message);
    id = inserted.data.id;
  }

  // Existing rows (and their `enabled` / `config`) are left as they are.
  const modules = await client
    .from("brand_modules")
    .upsert(
      MODULE_KEYS.map((module) => ({ brand_id: id, module, enabled: false })),
      { onConflict: "brand_id,module", ignoreDuplicates: true },
    )
    .select("module");
  if (modules.error) return fail(`brand_modules for "${brand.name}"`, modules.error.message);

  const scheduleAdded = await ensureSchedule(client, id, brand);

  return { id, name: brand.name, created, modulesAdded: modules.data.length, scheduleAdded };
};

export const normalizeOwnerEmail = (email: string): string => email.trim().toLowerCase();

// `client` must use the service role (bypasses RLS). Existing brands keep their prompts.
export const ensureOwner = async (client: ServiceClient, rawEmail: string): Promise<EnsureOwnerResult> => {
  const email = normalizeOwnerEmail(rawEmail);
  const user = await ensureUser(client, email);

  // The auth.users trigger creates the profile; read the role before promoting.
  const profile = await client.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile.error) return fail("select profile", profile.error.message);
  if (!profile.data) return fail("select profile", "no profile row (is the handle_new_user trigger applied?)");

  const promoted = await client.from("profiles").update({ role: "super_admin" }).eq("id", user.id);
  if (promoted.error) return fail("promote to super_admin", promoted.error.message);

  const brands: EnsureOwnerBrand[] = [];
  for (const brand of SEED_BRANDS) brands.push(await ensureBrand(client, user.id, brand));

  return { userId: user.id, email, userCreated: user.created, previousRole: profile.data.role, brands };
};
