import { LogOutIcon } from "lucide-react";
import { signOut } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SignOutButtonProps = {
  className?: string;
};

// Plain form post, so sign-out works before (or without) JS.
export const SignOutButton = ({ className }: SignOutButtonProps) => (
  <form action={signOut}>
    <Button
      type="submit"
      variant="ghost"
      className={cn("w-full justify-start text-muted-foreground hover:text-foreground", className)}
    >
      <LogOutIcon aria-hidden className="size-5" />
      Sign out
    </Button>
  </form>
);
