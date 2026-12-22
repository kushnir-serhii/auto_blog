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
import { BRANDS_PATH, brandHref } from "@/features/brands/format";
import type { BrandResult } from "@/lib/db/brands";
import { createBrand, deleteBrand, updateBrand } from "@/lib/db/brands";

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
