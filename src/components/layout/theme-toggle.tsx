"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { applyTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

type ThemeToggleProps = {
  className?: string;
};

// Icons switch via the `.dark` class, so server and client render the same markup.
export const ThemeToggle = ({ className }: ThemeToggleProps) => {
  const handleClick = () => {
    const isDark = document.documentElement.classList.contains("dark");
    applyTheme(isDark ? "light" : "dark");
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Toggle dark theme"
      className={cn("text-muted-foreground hover:text-foreground", className)}
      onClick={handleClick}
    >
      <SunIcon aria-hidden className="size-5 dark:hidden" />
      <MoonIcon aria-hidden className="hidden size-5 dark:block" />
    </Button>
  );
};
