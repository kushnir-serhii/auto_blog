import { BrandMark } from "@/components/layout/brand-mark";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export const AppSidebar = () => (
  <aside className="sticky top-0 hidden h-dvh w-sidebar shrink-0 flex-col gap-6 border-r bg-sidebar p-4 text-sidebar-foreground md:flex">
    <div className="px-1">
      <BrandMark />
    </div>
    <SidebarNav />
    <div className="mt-auto flex items-center justify-between gap-2 px-1">
      <span className="text-sm text-muted-foreground">Theme</span>
      <ThemeToggle />
    </div>
  </aside>
);
