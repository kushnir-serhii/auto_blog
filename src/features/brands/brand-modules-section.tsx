import { setModuleEnabledAction } from "@/features/brands/actions";
import { BrandModuleRow } from "@/features/brands/brand-module-row";
import { BrandSection } from "@/features/brands/brand-section";
import { moduleLabel } from "@/features/brands/format";
import { isModuleAvailable, moduleDescription } from "@/features/brands/modules";
import type { BrandModule } from "@/lib/db/brands";

type BrandModulesSectionProps = {
  brandId: string;
  modules: BrandModule[];
};

// Every module in MODULE_KEYS order; modules not built yet show their stored state, disabled.
export const BrandModulesSection = ({ brandId, modules }: BrandModulesSectionProps) => (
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
        />
      ))}
    </ul>
  </BrandSection>
);
