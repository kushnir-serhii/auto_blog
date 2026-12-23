"use client";

import { useSyncExternalStore } from "react";
import { toListedTimeZone } from "@/features/brands/schedule-form-state";
import { isValidTimeZone } from "@/features/scout/schedule-time";

// The browser's IANA time zone (aliases of listed zones mapped to the listed name), or null on the
// server and during hydration (so the server HTML and the first client render match). The zone doesn't change while the page is open, so nothing to subscribe to.
const subscribe = (): (() => void) => () => {};

const readBrowserZone = (): string | null => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isValidTimeZone(zone) ? toListedTimeZone(zone) : null;
};

const readServerZone = (): string | null => null;

export const useBrowserTimeZone = (): string | null => useSyncExternalStore(subscribe, readBrowserZone, readServerZone);
