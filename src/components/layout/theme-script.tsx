"use client";

import { THEME_SCRIPT } from "@/lib/theme";

/**
 * Inline script that sets the theme before first paint. Rendered as
 * `text/plain` on the client so React does not warn about script tags;
 * the server HTML keeps it executable.
 */
export const ThemeScript = () => (
  <script
    type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
    suppressHydrationWarning
    dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
  />
);
