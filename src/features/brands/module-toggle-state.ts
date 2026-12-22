import { isModuleAvailable } from "@/features/brands/modules";
import type { BrandModule, BrandResult, ModuleKey } from "@/lib/db/brands";

// State shared by a module switch (client) and setModuleEnabledAction. Pure: no server-only imports.

export type ModuleToggleState =
  | { status: "idle" }
  | { status: "saved"; enabled: boolean }
  | { status: "error"; message: string };

export const MODULE_NOT_AVAILABLE = "This module isn't built yet, so it can't be switched on or off.";
const NOT_CONFIGURED = "Saving isn't available: Supabase isn't configured.";
const NOT_FOUND = "This brand doesn't exist anymore. Go back to Brands.";

// null = allowed; otherwise the error state to return without touching the DB.
export const checkModuleToggle = (module: ModuleKey, available?: readonly ModuleKey[]): ModuleToggleState | null =>
  isModuleAvailable(module, available) ? null : { status: "error", message: MODULE_NOT_AVAILABLE };

export const toModuleToggleState = (result: BrandResult<{ module: BrandModule }>): ModuleToggleState => {
  switch (result.status) {
    case "ok":
      return { status: "saved", enabled: result.module.enabled };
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
};
