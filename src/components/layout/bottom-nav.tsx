"use client";

import { usePathname } from "next/navigation";
import { BottomNavList } from "@/components/layout/bottom-nav-list";

// Reads the pathname for the active link. On routes with a dynamic param (e.g. /brands/[id]) the
// pathname isn't known while prerendering, so render this inside <Suspense> with
// <BottomNavList pathname={null} /> as the fallback.
export const BottomNav = () => <BottomNavList pathname={usePathname()} />;
