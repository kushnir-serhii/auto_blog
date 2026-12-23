import { z } from "zod";

// The labeled pair set of the dedupe eval (`evals/dedupe/dataset.json`, spec 004 slice 8). Each pair
// is two source items and whether the scout should treat the second as a repeat of the first.
// Pure: the caller reads the file and passes the parsed JSON in.

export const DEDUPE_PAIR_LABELS = ["duplicate", "distinct"] as const;
export type DedupePairLabel = (typeof DEDUPE_PAIR_LABELS)[number];

export const DEDUPE_PAIR_KINDS = [
  "same_story_reworded",
  "same_url_variant",
  "same_topic_different_story",
  "unrelated",
] as const;
export type DedupePairKind = (typeof DEDUPE_PAIR_KINDS)[number];

// Every kind has exactly one correct label, so a mislabeled pair fails to load.
export const LABEL_OF_KIND: Readonly<Record<DedupePairKind, DedupePairLabel>> = {
  same_story_reworded: "duplicate",
  same_url_variant: "duplicate",
  same_topic_different_story: "distinct",
  unrelated: "distinct",
};

export const DEDUPE_PAIR_LANGS = ["en", "uk"] as const;
export const DEDUPE_PAIR_NICHES = ["wellness", "freelance"] as const;

const pairItemSchema = z.strictObject({
  title: z.string().trim().min(1).max(300),
  summary: z.string().trim().max(500).optional(),
  url: z.url({ protocol: /^https?$/ }).optional(),
});

const pairSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/, "id must be kebab-case"),
    a: pairItemSchema,
    b: pairItemSchema,
    label: z.enum(DEDUPE_PAIR_LABELS),
    kind: z.enum(DEDUPE_PAIR_KINDS),
    // Language of `a`; cross-language pairs (a and b in different languages) are listed under it.
    lang: z.enum(DEDUPE_PAIR_LANGS),
    niche: z.enum(DEDUPE_PAIR_NICHES),
  })
  .refine((pair) => LABEL_OF_KIND[pair.kind] === pair.label, {
    message: "label does not match kind",
    path: ["label"],
  });

const datasetSchema = z
  .strictObject({
    version: z.literal(1),
    description: z.string().optional(),
    pairs: z.array(pairSchema).min(1),
  })
  .superRefine((dataset, ctx) => {
    const seen = new Set<string>();
    dataset.pairs.forEach((pair, index) => {
      if (seen.has(pair.id)) ctx.addIssue({ code: "custom", message: `duplicate id ${pair.id}`, path: ["pairs", index, "id"] });
      seen.add(pair.id);
    });
  });

export type DedupePairItem = z.output<typeof pairItemSchema>;
export type DedupePair = z.output<typeof pairSchema>;
export type DedupeDataset = z.output<typeof datasetSchema>;

// Throws one readable error listing the first few problems (path + message).
export const parseDedupeDataset = (json: unknown): DedupeDataset => {
  const parsed = datasetSchema.safeParse(json);
  if (parsed.success) return parsed.data;
  const details = parsed.error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid dedupe dataset: ${details}`);
};
