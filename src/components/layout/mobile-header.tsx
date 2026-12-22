import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountBoundary } from "@/features/auth/account-boundary";
import { MobileAccount } from "@/features/auth/mobile-account";

export const MobileHeader = () => (
  <header className="sticky top-0 z-40 flex items-center justify-between gap-2 border-b bg-background/95 px-4 backdrop-blur md:hidden">
    <BrandMark />
    <div className="-mr-2 flex items-center">
      <ThemeToggle />
      <AccountBoundary fallback={<Skeleton aria-hidden="true" className="m-1.5 size-8 rounded-full" />}>
        <MobileAccount />
      </AccountBoundary>
    </div>
  </header>
);
