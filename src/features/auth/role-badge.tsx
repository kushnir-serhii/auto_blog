import { Badge } from "@/components/ui/badge";
import type { AppRole } from "@/lib/auth/roles";

const ROLE_LABELS = {
  user: null,
  admin: "Admin",
  super_admin: "Super admin",
} as const satisfies Record<AppRole, string | null>;

type RoleBadgeProps = {
  role: AppRole;
};

// Shown only for elevated roles; regular users get no badge.
export const RoleBadge = ({ role }: RoleBadgeProps) => {
  const label = ROLE_LABELS[role];
  if (!label) return null;
  return (
    <Badge variant="secondary" className="shrink-0">
      {label}
    </Badge>
  );
};
