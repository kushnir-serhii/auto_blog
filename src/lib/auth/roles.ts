import type { Database } from "@/lib/supabase/database.types";

export type AppRole = Database["public"]["Enums"]["app_role"];

// Higher rank includes every lower one: super_admin > admin > user.
const ROLE_RANK = {
  user: 0,
  admin: 1,
  super_admin: 2,
} as const satisfies Record<AppRole, number>;

export const hasRole = (actual: AppRole, required: AppRole): boolean =>
  ROLE_RANK[actual] >= ROLE_RANK[required];

export class InsufficientRoleError extends Error {
  readonly actual: AppRole;
  readonly required: AppRole;

  constructor(actual: AppRole, required: AppRole) {
    super(`This action needs the "${required}" role`);
    this.name = "InsufficientRoleError";
    this.actual = actual;
    this.required = required;
  }
}

// Throws InsufficientRoleError when `actual` ranks below `required`.
export const assertRole = (actual: AppRole, required: AppRole): void => {
  if (!hasRole(actual, required)) throw new InsufficientRoleError(actual, required);
};
