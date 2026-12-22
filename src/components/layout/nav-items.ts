import { FileTextIcon, GaugeIcon, LightbulbIcon, StoreIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type NavItem = {
  href: "/topics" | "/drafts" | "/brands" | "/usage";
  label: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/topics", label: "Topics", icon: LightbulbIcon },
  { href: "/drafts", label: "Drafts", icon: FileTextIcon },
  { href: "/brands", label: "Brands", icon: StoreIcon },
  { href: "/usage", label: "Usage", icon: GaugeIcon },
];

/** `/` shows Topics; nested routes (e.g. `/drafts/123`) keep their section active. */
export const isActivePath = (pathname: string, href: NavItem["href"]): boolean => {
  if (href === "/topics" && pathname === "/") return true;
  return pathname === href || pathname.startsWith(`${href}/`);
};
