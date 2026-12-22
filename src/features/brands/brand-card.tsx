import Link from "next/link";
import { CalendarClockIcon, ChevronRightIcon } from "lucide-react";
import { BrandLanguages } from "@/features/brands/brand-languages";
import { BrandModules } from "@/features/brands/brand-modules";
import { brandHref, formatScheduleLine } from "@/features/brands/format";
import type { BrandListItem } from "@/lib/db/brands";

type BrandCardProps = {
  brand: BrandListItem;
};

// The whole card is the link (stretched from the name), so the touch target is the full card.
export const BrandCard = ({ brand }: BrandCardProps) => (
  <li className="relative flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 text-sm text-card-foreground ring-1 ring-foreground/10 transition-colors hover:bg-muted/50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring">
    <div className="flex items-start justify-between gap-3">
      <h2 className="min-w-0 font-heading text-base leading-snug font-semibold wrap-anywhere line-clamp-2">
        <Link
          href={brandHref(brand.id)}
          className="outline-none after:absolute after:inset-0 after:rounded-xl"
        >
          {brand.name}
        </Link>
      </h2>
      <div className="flex shrink-0 items-center gap-2">
        <BrandLanguages languages={brand.languages} />
        <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
      </div>
    </div>
    <p className="line-clamp-2 wrap-anywhere text-muted-foreground">{brand.nichePrompt}</p>
    <p className="flex items-center gap-2 text-xs tabular-nums">
      <CalendarClockIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="sr-only">Schedule: </span>
      <span className="min-w-0 truncate">{formatScheduleLine(brand.schedule)}</span>
    </p>
    <BrandModules modules={brand.enabledModules} />
  </li>
);
