import type { ReactNode } from "react";
import { BackToDraftsLink } from "@/features/drafts/back-to-drafts-link";

type DraftPageHeaderProps = {
  title: string;
  backHref?: string;
  // Meta line under the title (brand, topic, status…).
  children?: ReactNode;
};

// Back link + the article title (wraps; long titles never overflow).
export const DraftPageHeader = ({ title, backHref, children }: DraftPageHeaderProps) => (
  <header className="flex min-w-0 flex-col gap-1">
    <BackToDraftsLink href={backHref} />
    <h1 className="font-heading text-2xl leading-tight font-semibold tracking-tight wrap-anywhere">{title}</h1>
    {children}
  </header>
);
