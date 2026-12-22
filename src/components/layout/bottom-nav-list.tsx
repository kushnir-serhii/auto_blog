import Link from "next/link";
import { isActivePath, NAV_ITEMS } from "@/components/layout/nav-items";
import { cn } from "@/lib/utils";

type BottomNavListProps = {
  // null while the pathname isn't known yet (prerendered shell of a dynamic route): nothing is active.
  pathname: string | null;
};

export const BottomNavList = ({ pathname }: BottomNavListProps) => (
  <nav
    aria-label="Main"
    className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
  >
    <ul className="grid h-bottom-nav grid-cols-4">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname !== null && isActivePath(pathname, href);
        return (
          <li key={href} className="flex">
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-touch flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors -outline-offset-2",
                active ? "text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "absolute inset-x-1/4 top-0 h-0.5 rounded-full bg-primary transition-opacity",
                  active ? "opacity-100" : "opacity-0",
                )}
              />
              <Icon aria-hidden className="size-5" />
              <span>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  </nav>
);
