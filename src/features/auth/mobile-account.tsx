import { AccountMenu } from "@/features/auth/account-menu";
import { getCurrentUser } from "@/lib/auth/current-user";

// Mobile header account button. Request-time: render inside AccountBoundary.
export const MobileAccount = async () => {
  const user = await getCurrentUser();
  if (!user) return null;
  return <AccountMenu email={user.email} role={user.role} />;
};
