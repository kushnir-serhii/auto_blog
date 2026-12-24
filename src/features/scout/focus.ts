import { z } from "zod";
import type { Sources } from "@/features/brands/schemas";

// Optional focus of one scout run (spec 006): the owner's own text that steers this search only.
// Pure and client-safe (the Topics page uses FOCUS_MAX for its counter).
// - Trimmed; blank / whitespace-only = no focus.
// - At most FOCUS_MAX characters after trimming; longer is refused with FOCUS_TOO_LONG.

export const FOCUS_MAX = 300;
export const FOCUS_TOO_LONG = `Keep the focus to ${FOCUS_MAX} characters or fewer.`;

// Input of runScoutJob / the scout-run payload: optional; "" and "   " read as undefined.
export const focusSchema = z
  .string({ error: "Write the focus as text." })
  .trim()
  .max(FOCUS_MAX, FOCUS_TOO_LONG)
  .optional()
  .transform((value) => (value ? value : undefined));

export type FocusResult = { ok: true; focus: string | undefined } | { ok: false; message: string };

// Form / action input → focus or a readable message.
export const parseFocus = (value: unknown): FocusResult => {
  if (value === undefined || value === null) return { ok: true, focus: undefined };
  const parsed = focusSchema.safeParse(value);
  if (parsed.success) return { ok: true, focus: parsed.data };
  return { ok: false, message: parsed.error.issues[0]?.message ?? FOCUS_TOO_LONG };
};

// The brand's sources plus the focus as one extra Google News query for this run only (searched in
// the brand's first language, like every query). A focus that repeats a saved query adds nothing.
export const withFocusQuery = (sources: Sources, focus: string | undefined): Sources => {
  if (!focus) return sources;
  const key = focus.toLowerCase();
  if (sources.queries.some((query) => query.toLowerCase() === key)) return sources;
  return { ...sources, queries: [...sources.queries, focus] };
};
