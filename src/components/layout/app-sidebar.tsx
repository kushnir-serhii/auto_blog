import { Suspense } from "react";
import { BrandMark } from "@/components/layout/brand-mark";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { SidebarNavList } from "@/components/layout/sidebar-nav-list";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AccountBoundary } from "@/features/auth/account-boundary";
import { SidebarAccount } from "@/features/auth/sidebar-account";
import { SidebarAccountSkeleton } from "@/features/auth/sidebar-account-skeleton";

export const AppSidebar = () => (
  <aside className="sticky top-0 hidden h-dvh w-sidebar shrink-0 flex-col gap-6 border-r bg-sidebar p-4 text-sidebar-foreground md:flex">
    <div className="px-1">
      <BrandMark />
    </div>
    <Suspense fallback={<SidebarNavList pathname={null} />}>
      <SidebarNav />
    </Suspense>
    <div className="mt-auto flex flex-col gap-2">
      <AccountBoundary fallback={<SidebarAccountSkeleton />}>
        <SidebarAccount />
      </AccountBoundary>
      <div className="flex items-center justify-between gap-2 border-t border-sidebar-border px-1 pt-2">
        <span className="text-sm text-muted-foreground">Theme</span>
        <ThemeToggle />
      </div>
    </div>
  </aside>
);
