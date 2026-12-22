"use client";

import { usePathname } from "next/navigation";
import { SidebarNavList } from "@/components/layout/sidebar-nav-list";

// Reads the pathname for the active link. On routes with a dynamic param (e.g. /brands/[id]) the
// pathname isn't known while prerendering, so render this inside <Suspense> with
// <SidebarNavList pathname={null} /> as the fallback.
export const SidebarNav = () => <SidebarNavList pathname={usePathname()} />;
