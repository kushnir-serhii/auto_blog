import { Badge } from "@/components/ui/badge";
import { moduleLabel } from "@/features/brands/format";
import type { ModuleKey } from "@/lib/db/brands";

type BrandModulesProps = {
  modules: ModuleKey[];
};

export const BrandModules = ({ modules }: BrandModulesProps) =>
  modules.length === 0 ? (
    <p className="text-xs text-muted-foreground">No modules on</p>
  ) : (
    <ul aria-label="Modules on" className="flex flex-wrap gap-1">
      {modules.map((module) => (
        <li key={module}>
          <Badge variant="secondary">{moduleLabel(module)}</Badge>
        </li>
      ))}
    </ul>
  );
