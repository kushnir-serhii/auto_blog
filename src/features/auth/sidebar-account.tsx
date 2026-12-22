import { UserRoundIcon } from "lucide-react";
import { RoleBadge } from "@/features/auth/role-badge";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { getCurrentUser } from "@/lib/auth/current-user";

// Desktop sidebar footer: who is signed in + sign out. Request-time: render inside AccountBoundary.
export const SidebarAccount = async () => {
  const user = await getCurrentUser();
  if (!user) return null;
  const email = user.email ?? "Signed in";

  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-touch min-w-0 items-center gap-3 px-1">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground"
        >
          <UserRoundIcon className="size-4" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm font-medium" title={email}>
            {email}
          </p>
          <RoleBadge role={user.role} />
        </div>
      </div>
      <SignOutButton className="px-3" />
    </div>
  );
};
