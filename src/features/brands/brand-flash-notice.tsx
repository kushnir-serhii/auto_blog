"use client";

import { useEffect } from "react";
import { CircleCheckIcon } from "lucide-react";

type BrandFlashNoticeProps = {
  title: string;
  description?: string;
};

// One-time result after a redirect (?created=1, ?deleted=1). The query is dropped from the address
// without a server round trip, so a reload or a shared link doesn't show it again.
export const BrandFlashNotice = ({ title, description }: BrandFlashNoticeProps) => {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.search === "") return;
    url.search = "";
    window.history.replaceState(window.history.state, "", url);
  }, []);

  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-lg border border-accent bg-accent/60 px-4 py-3 text-sm text-accent-foreground"
    >
      <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{title}</p>
        {description ? <p>{description}</p> : null}
      </div>
    </div>
  );
};
