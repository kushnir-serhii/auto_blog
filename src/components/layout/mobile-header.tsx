import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export const MobileHeader = () => (
  <header className="sticky top-0 z-40 flex items-center justify-between gap-2 border-b bg-background/95 px-4 backdrop-blur md:hidden">
    <BrandMark />
    <ThemeToggle className="-mr-2" />
  </header>
);
