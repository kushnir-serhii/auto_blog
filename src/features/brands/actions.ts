"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  FIELDS_NEED_FIXING,
  brandToFormValues,
  readBrandFormData,
  toBrandFieldErrors,
  toBrandFormInput,
} from "@/features/brands/brand-form-state";
import type { BrandFormState, BrandFormValues } from "@/features/brands/brand-form-state";
import {
  BLOG_WRITER_NEEDS_FIXING,
  blogWriterToFormValues,
  readBlogWriterFormData,
  toBlogWriterFieldErrors,
  toBlogWriterInput,
} from "@/features/brands/blog-writer-form-state";
import type { BlogWriterFormState } from "@/features/brands/blog-writer-form-state";
import { BRANDS_PATH, brandHref } from "@/features/brands/format";
import { checkModuleToggle, toModuleToggleState } from "@/features/brands/module-toggle-state";
import type { ModuleToggleState } from "@/features/brands/module-toggle-state";
import {
  SCHEDULE_NEEDS_FIXING,
  hasScheduleErrors,
  readScheduleFormData,
  scheduleToFormValues,
  toScheduleErrors,
} from "@/features/brands/schedule-form-state";
import type { ScheduleFormState } from "@/features/brands/schedule-form-state";
import { scheduleFormSchema, toFieldIssues } from "@/features/brands/schemas";
import type { BrandResult, ModuleKey } from "@/lib/db/brands";
import { createBrand, deleteBrand, saveBlogWriterConfig, saveSchedule, setModuleEnabled, updateBrand } from "@/lib/db/brands";

// Brand form actions (003 slice 3). Validation happens in the data layer with the shared brandFormSchema;
// these map its results to form state and handle revalidate / redirect.

const NOT_CONFIGURED = "Saving isn't available: Supabase isn't configured.";
const NOT_FOUND = "This brand doesn't exist anymore. Go back to Brands.";

export type DeleteBrandState = { status: "idle" } | { status: "error"; message: string };

const toErrorState = (result: Exclude<BrandResult<unknown>, { status: "ok" }>, values: BrandFormValues): BrandFormState => {
  switch (result.status) {
    case "not_configured":
      return { status: "error", message: NOT_CONFIGURED, fieldErrors: {}, values };
    case "not_found":
      return { status: "error", message: NOT_FOUND, fieldErrors: {}, values };
    case "error": {
      const fieldErrors = toBrandFieldErrors(result.issues ?? []);
      const hasFieldErrors = Object.keys(fieldErrors).length > 0;
      return { status: "error", message: hasFieldErrors ? FIELDS_NEED_FIXING : result.message, fieldErrors, values };
    }
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};

// On success: to the new brand's page (modules and schedule are set up there), with a one-time notice.
export const createBrandAction = async (_previous: BrandFormState, formData: FormData): Promise<BrandFormState> => {
  const values = readBrandFormData(formData);
  const result = await createBrand(toBrandFormInput(values));
  if (result.status !== "ok") return toErrorState(result, values);
  revalidatePath(BRANDS_PATH);
  redirect(`${brandHref(result.id)}?created=1`);
};

// Bound to the brand id on the page; saves in place.
export const updateBrandAction = async (
  id: string,
  _previous: BrandFormState,
  formData: FormData,
): Promise<BrandFormState> => {
  const values = readBrandFormData(formData);
  const result = await updateBrand(id, toBrandFormInput(values));
  if (result.status !== "ok") return toErrorState(result, values);
  revalidatePath(BRANDS_PATH);
  revalidatePath(brandHref(id));
  return { status: "saved", values: brandToFormValues(result.brand) };
};

// Bound to the brand id; the confirm step happens on the client before this runs.
// useActionState also passes the previous state and form data; neither is needed.
export const deleteBrandAction = async (id: string): Promise<DeleteBrandState> => {
  const result = await deleteBrand(id);
  switch (result.status) {
    case "ok":
      break;
    case "not_configured":
      return { status: "error", message: NOT_CONFIGURED };
    case "not_found":
      return { status: "error", message: NOT_FOUND };
    case "error":
      return { status: "error", message: result.message };
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
  revalidatePath(BRANDS_PATH);
  revalidatePath(brandHref(id));
  redirect(`${BRANDS_PATH}?deleted=1`);
};

const revalidateBrand = (id: string): void => {
  revalidatePath(BRANDS_PATH);
  revalidatePath(brandHref(id));
};

// Bound to the brand id and module on the page; called from the module switch. Modules that aren't
// built yet (AVAILABLE_MODULES) are refused here too, not only disabled in the UI.
export const setModuleEnabledAction = async (
  brandId: string,
  module: ModuleKey,
  enabled: boolean,
): Promise<ModuleToggleState> => {
  const blocked = checkModuleToggle(module);
  if (blocked) return blocked;
  const state = toModuleToggleState(await setModuleEnabled(brandId, module, enabled));
  if (state.status === "saved") revalidateBrand(brandId);
  return state;
};

// Bound to the brand id; upserts the brand's one schedule (creates it for brands seeded before 003).
// Validated with the shared schema here for row errors, and again in the data layer.
export const saveScheduleAction = async (
  brandId: string,
  _previous: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> => {
  const parsed = scheduleFormSchema.safeParse(readScheduleFormData(formData));
  if (!parsed.success) {
    const errors = toScheduleErrors(toFieldIssues(parsed.error));
    return { status: "error", message: hasScheduleErrors(errors) ? SCHEDULE_NEEDS_FIXING : (parsed.error.issues[0]?.message ?? SCHEDULE_NEEDS_FIXING), errors };
  }
  const result = await saveSchedule(brandId, parsed.data);
  switch (result.status) {
    case "ok":
      revalidateBrand(brandId);
      return { status: "saved", values: scheduleToFormValues(result.schedule) };
    case "not_configured":
      return { status: "error", message: NOT_CONFIGURED, errors: toScheduleErrors([]) };
    case "not_found":
      return { status: "error", message: NOT_FOUND, errors: toScheduleErrors([]) };
    case "error": {
      const errors = toScheduleErrors(result.issues ?? []);
      return { status: "error", message: hasScheduleErrors(errors) ? SCHEDULE_NEEDS_FIXING : result.message, errors };
    }
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};

// Bound to the brand id; saves the Blog writer settings (007). Validated with the shared schema in the
// data layer; field issues map to the form's fields.
export const saveBlogWriterConfigAction = async (
  brandId: string,
  _previous: BlogWriterFormState,
  formData: FormData,
): Promise<BlogWriterFormState> => {
  const values = readBlogWriterFormData(formData);
  const result = await saveBlogWriterConfig(brandId, toBlogWriterInput(values));
  switch (result.status) {
    case "ok":
      revalidateBrand(brandId);
      return { status: "saved", values: blogWriterToFormValues(result.config) };
    case "not_configured":
      return { status: "error", message: NOT_CONFIGURED, fieldErrors: {}, values };
    case "not_found":
      return { status: "error", message: NOT_FOUND, fieldErrors: {}, values };
    case "error": {
      const fieldErrors = toBlogWriterFieldErrors(result.issues ?? []);
      const hasFieldErrors = Object.keys(fieldErrors).length > 0;
      return { status: "error", message: hasFieldErrors ? BLOG_WRITER_NEEDS_FIXING : result.message, fieldErrors, values };
    }
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
