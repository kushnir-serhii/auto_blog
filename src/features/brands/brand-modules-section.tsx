import { saveBlogWriterConfigAction, setModuleEnabledAction } from "@/features/brands/actions";
import { BrandBlogWriterForm } from "@/features/brands/brand-blog-writer-form";
import { blogWriterToFormValues } from "@/features/brands/blog-writer-form-state";
import { BrandModuleRow } from "@/features/brands/brand-module-row";
import { BrandSection } from "@/features/brands/brand-section";
import { moduleLabel } from "@/features/brands/format";
import { isModuleAvailable, moduleDescription } from "@/features/brands/modules";
import type { BlogWriterSettings, BrandModule } from "@/lib/db/brands";

type BrandModulesSectionProps = {
  brandId: string;
  modules: BrandModule[];
  blogWriter: BlogWriterSettings;
};

// Every module in MODULE_KEYS order; modules not built yet show their stored state, disabled. Built
// modules with settings show their form under the switch (on or off, so it can be set up first).
export const BrandModulesSection = ({ brandId, modules, blogWriter }: BrandModulesSectionProps) => (
  <BrandSection
    id="brand-modules-heading"
    title="Modules"
    description="Optional steps after the scout finds a topic. Each one is off until you switch it on. Changes save right away."
  >
    <ul className="flex flex-col divide-y divide-border">
      {modules.map(({ module, enabled }) => (
        <BrandModuleRow
          key={module}
          module={module}
          label={moduleLabel(module)}
          description={moduleDescription(module)}
          enabled={enabled}
          available={isModuleAvailable(module)}
          action={setModuleEnabledAction.bind(null, brandId, module)}
        >
          {module === "blog_writer" && isModuleAvailable(module) ? (
            <BrandBlogWriterForm
              key={brandId}
              action={saveBlogWriterConfigAction.bind(null, brandId)}
              initialValues={blogWriterToFormValues(blogWriter.config)}
              usingDefaults={!blogWriter.saved}
            />
          ) : null}
        </BrandModuleRow>
      ))}
    </ul>
  </BrandSection>
);
