import { z } from "zod";
import { BRAND_LANGUAGES } from "@/features/brands/schemas";
import type { BrandLanguage } from "@/features/brands/schemas";

// `brand_modules.config` for the blog_writer module (007): where the publisher commits articles and
// whose name they carry. Pure: no server-only imports.

export const BLOG_REPO_MAX = 140;
export const BLOG_BRANCH_MAX = 100;
export const BLOG_CONTENT_DIR_MAX = 200;
export const BLOG_AUTHOR_NAME_MAX = 80;
export const BLOG_AUTHOR_BIO_MAX = 200;

// The `calmisu_landing` site's own default bio (its blog collection schema).
export const SITE_DEFAULT_AUTHOR_BIO = "Notes on anxiety, attention, and calm, practical tools.";

export type BlogWriterConfig = {
  // GitHub "owner/name".
  repo: string;
  branch: string;
  // Folder inside the repo, relative, no leading / trailing slash.
  contentDir: string;
  // Omitted = the site's defaults apply.
  authorName?: string;
  authorBio?: string;
  // Article language; omitted = the brand's first language.
  language?: BrandLanguage;
};

// Calmisu defaults (spec 007 → Decided): used until the owner saves the form.
export const BLOG_WRITER_DEFAULTS: Required<Omit<BlogWriterConfig, "language">> = {
  repo: "kushnir-serhii/calmisu_landing",
  branch: "main",
  contentDir: "src/content/blog",
  authorName: "Serhii K",
  authorBio: SITE_DEFAULT_AUTHOR_BIO,
};

const REPO_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
// A safe subset of git ref names: no "..", no leading / trailing "/" or ".", no "//", no ".lock" end.
const BRANCH_PATTERN = /^(?!.*\.\.)(?!.*\/\/)(?![./])(?!.*[./]$)(?!.*\.lock$)[A-Za-z0-9._/-]+$/;
const DIR_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${label} to ${max} characters or fewer.`)
    .optional()
    .transform((value) => (value ? value : undefined));

export const blogWriterConfigSchema = z.object({
  repo: z
    .string({ error: "Enter the repository as owner/name." })
    .trim()
    .min(1, "Enter the repository as owner/name.")
    .max(BLOG_REPO_MAX, `Keep the repository to ${BLOG_REPO_MAX} characters or fewer.`)
    .regex(REPO_PATTERN, 'Use the GitHub "owner/name" form, e.g. kushnir-serhii/calmisu_landing.'),
  branch: z
    .string({ error: "Enter a branch." })
    .trim()
    .min(1, "Enter a branch.")
    .max(BLOG_BRANCH_MAX, `Keep the branch to ${BLOG_BRANCH_MAX} characters or fewer.`)
    .regex(BRANCH_PATTERN, "Use a branch name like main (letters, numbers, . _ - /)."),
  contentDir: z
    .string({ error: "Enter the posts folder." })
    .trim()
    // "src/content/blog/" and "./src/content/blog" read as "src/content/blog".
    .transform((value) => value.replace(/^\.\/+/, "").replace(/\/+$/, ""))
    .pipe(
      z
        .string()
        .min(1, "Enter the posts folder.")
        .max(BLOG_CONTENT_DIR_MAX, `Keep the folder to ${BLOG_CONTENT_DIR_MAX} characters or fewer.`)
        .superRefine((value, context) => {
          if (value.startsWith("/")) {
            context.addIssue({ code: "custom", message: "Use a folder inside the repository, without a leading /." });
          } else if (!value.split("/").every((part) => DIR_SEGMENT_PATTERN.test(part) && part !== "." && part !== "..")) {
            context.addIssue({
              code: "custom",
              message: 'Use a path like src/content/blog (letters, numbers, . _ - and /, no "..").',
            });
          }
        }),
    ),
  authorName: optionalText(BLOG_AUTHOR_NAME_MAX, "the author name"),
  authorBio: optionalText(BLOG_AUTHOR_BIO_MAX, "the author bio"),
  language: z.enum(BRAND_LANGUAGES, { error: "Pick a language from the list." }).optional(),
});

export type BlogWriterConfigInput = z.input<typeof blogWriterConfigSchema>;

// Lenient read of the stored config. `{}` (never saved) reads as the Calmisu defaults. A saved config
// (it has a repo) is read as stored: each invalid required field falls back to its default, an absent
// or invalid author field stays absent (the site's default applies).
export const readBlogWriterConfig = (stored: unknown): { config: BlogWriterConfig; saved: boolean } => {
  const value: Record<string, unknown> =
    stored !== null && typeof stored === "object" && !Array.isArray(stored) ? { ...stored } : {};
  const saved = typeof value.repo === "string" && value.repo.trim() !== "";
  if (!saved) return { config: { ...BLOG_WRITER_DEFAULTS }, saved: false };

  const shape = blogWriterConfigSchema.shape;
  const field = <T>(schema: z.ZodType<T>, input: unknown, fallback: T): T => {
    const parsed = schema.safeParse(input);
    return parsed.success ? parsed.data : fallback;
  };
  const config: BlogWriterConfig = {
    repo: field(shape.repo, value.repo, BLOG_WRITER_DEFAULTS.repo),
    branch: field(shape.branch, value.branch, BLOG_WRITER_DEFAULTS.branch),
    contentDir: field(shape.contentDir, value.contentDir, BLOG_WRITER_DEFAULTS.contentDir),
  };
  const authorName = field(shape.authorName, value.authorName, undefined);
  const authorBio = field(shape.authorBio, value.authorBio, undefined);
  const language = field(shape.language, value.language, undefined);
  if (authorName) config.authorName = authorName;
  if (authorBio) config.authorBio = authorBio;
  if (language) config.language = language;
  return { config, saved: true };
};

// The JSON written to `brand_modules.config`: absent optional fields are left out.
export const toStoredBlogWriterConfig = (config: BlogWriterConfig): Record<string, string> => {
  const stored: Record<string, string> = { repo: config.repo, branch: config.branch, contentDir: config.contentDir };
  if (config.authorName) stored.authorName = config.authorName;
  if (config.authorBio) stored.authorBio = config.authorBio;
  if (config.language) stored.language = config.language;
  return stored;
};
