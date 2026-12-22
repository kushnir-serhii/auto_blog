import { describe, expect, it } from "vitest";
import {
  brandToFormValues,
  readBrandFormData,
  toBrandFieldErrors,
  toBrandFormInput,
} from "@/features/brands/brand-form-state";
import { brandFormSchema, toFieldIssues } from "@/features/brands/schemas";

const formData = (entries: Array<[string, string]>): FormData => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe("brand form state", () => {
  it("reads typed values as they are, with every checked language", () => {
    const values = readBrandFormData(
      formData([
        ["name", "  Calmisu  "],
        ["nichePrompt", "Calm"],
        ["languages", "en"],
        ["languages", "uk"],
      ]),
    );
    expect(values).toEqual({ name: "  Calmisu  ", nichePrompt: "Calm", voicePrompt: "", languages: ["en", "uk"] });
  });

  it("maps schema issues to one message per field", () => {
    const parsed = brandFormSchema.safeParse(
      toBrandFormInput({ name: " ", nichePrompt: "", voicePrompt: "", languages: [] }),
    );
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(toBrandFieldErrors(toFieldIssues(parsed.error))).toEqual({
      name: "Enter a brand name.",
      nichePrompt: "Describe the niche the scout should look for.",
      languages: "Pick at least one language.",
    });
  });

  it("keeps the first message and ignores unknown paths", () => {
    expect(
      toBrandFieldErrors([
        { path: "languages.0", message: "First" },
        { path: "languages", message: "Second" },
        { path: "sources.rss.0", message: "Not a brand field" },
      ]),
    ).toEqual({ languages: "First" });
  });

  it("turns a stored brand into form values (null voice → empty)", () => {
    expect(brandToFormValues({ name: "A", nichePrompt: "B", voicePrompt: null, languages: ["uk"] })).toEqual({
      name: "A",
      nichePrompt: "B",
      voicePrompt: "",
      languages: ["uk"],
    });
  });
});
