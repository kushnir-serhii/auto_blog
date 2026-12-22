import { signOut } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";

// Minimal sign-out form (works without JS). Slice 3 moves it into the account menu.
export const SignOutButton = () => (
  <form action={signOut}>
    <Button type="submit" variant="outline">
      Sign out
    </Button>
  </form>
);
