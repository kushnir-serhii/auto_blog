import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppRole } from "@/lib/auth/roles";
import type { Database } from "@/lib/supabase/database.types";

// Local owner bootstrap used by `pnpm db:owner` (scripts/db-owner.ts): create the owner auth user,
// promote them to super_admin and add the two seed brands with every module off. Idempotent.
// Type-only imports on purpose: the script runs this file directly with Node type stripping,
// which can't resolve the `@/` alias (type imports are erased).

type ServiceClient = SupabaseClient<Database>;
type ModuleKey = Database["public"]["Enums"]["module_key"];
type BrandInsert = Database["public"]["Tables"]["brands"]["Insert"];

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

type SeedBrand = Pick<BrandInsert, "name" | "niche_prompt" | "voice_prompt" | "languages">;

// Placeholder prompts; the real ones are written in spec 003.
export const SEED_BRANDS = [
  {
    name: "Calmisu",
    languages: ["en"],
    niche_prompt:
      "Placeholder (replace in 003): wellness and anxiety-relief content for the Calmisu blog: calm, practical self-care ideas for everyday stress. No medical claims, diagnoses or treatment advice.",
    voice_prompt: "Placeholder: warm, calm and plain-spoken; second person; short paragraphs.",
  },
  {
    name: "Freelancer Instagram",
    languages: ["en", "uk"],
    niche_prompt:
      "Placeholder (replace in 003): freelance web development and AI workflows: practical tips, tools and behind-the-scenes of client work.",
    voice_prompt: "Placeholder: friendly and practical; first person; short captions in English and Ukrainian.",
  },
] as const satisfies readonly SeedBrand[];

export type EnsureOwnerBrand = {
  id: string;
  name: string;
  created: boolean;
  modulesAdded: number;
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
      .insert({ ...brand, languages: [...(brand.languages ?? [])], owner_id: ownerId })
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

  return { id, name: brand.name, created, modulesAdded: modules.data.length };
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
