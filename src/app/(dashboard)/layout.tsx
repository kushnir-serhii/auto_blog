import { Suspense } from "react";
import type { ReactNode } from "react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { BottomNav } from "@/components/layout/bottom-nav";
import { BottomNavList } from "@/components/layout/bottom-nav-list";
import { MobileHeader } from "@/components/layout/mobile-header";
import { DashboardGuard } from "@/features/auth/dashboard-guard";

type DashboardLayoutProps = {
  children: ReactNode;
};

const DashboardLayout = ({ children }: DashboardLayoutProps) => (
  <div className="flex min-h-dvh flex-1">
    <a
      href="#main"
      className="sr-only rounded-lg bg-background px-4 py-3 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
    >
      Skip to content
    </a>
    <AppSidebar />
    <div className="flex min-w-0 flex-1 flex-col">
      <MobileHeader />
      <main
        id="main"
        className="mx-auto flex w-full max-w-content flex-1 flex-col gap-6 px-4 pt-6 pb-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom)+var(--spacing)*6)] md:px-8 md:pt-10 md:pb-10"
      >
        <DashboardGuard>{children}</DashboardGuard>
      </main>
    </div>
    <Suspense fallback={<BottomNavList pathname={null} />}>
      <BottomNav />
    </Suspense>
  </div>
);

export default DashboardLayout;
