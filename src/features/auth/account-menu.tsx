"use client";

import { LogOutIcon, UserRoundIcon } from "lucide-react";
import { signOut } from "@/features/auth/actions";
import { RoleBadge } from "@/features/auth/role-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AppRole } from "@/lib/auth/roles";

type AccountMenuProps = {
  email: string | null;
  role: AppRole;
};

export const AccountMenu = ({ email, role }: AccountMenuProps) => {
  const label = email ?? "Signed in";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Account"
          className="text-muted-foreground hover:text-foreground"
        >
          <span
            aria-hidden
            className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-foreground"
          >
            <UserRoundIcon className="size-4" />
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 max-w-(--radix-dropdown-menu-content-available-width)">
        <DropdownMenuLabel className="flex flex-col items-start gap-1 px-2 py-2">
          <span className="text-xs font-normal text-muted-foreground">Signed in as</span>
          <span className="w-full truncate text-sm font-medium text-foreground" title={label}>
            {label}
          </span>
          <RoleBadge role={role} />
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <form action={signOut}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOutIcon aria-hidden className="size-5" />
              Sign out
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
