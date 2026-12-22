import { UsageEventUnits } from "@/features/usage/usage-event-units";
import { UsageFixtureBadge } from "@/features/usage/usage-fixture-badge";
import { formatCoins, formatDateTime, formatJobKind, formatProvider, formatUsd } from "@/features/usage/format";
import type { UsageEventItem } from "@/lib/db/usage";

type UsageEventCardProps = {
  event: UsageEventItem;
};

// Stacked list item (below lg).
export const UsageEventCard = ({ event }: UsageEventCardProps) => (
  <li className="space-y-1 px-4 py-3 text-sm">
    <div className="flex items-baseline justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium" title={event.model}>
          {event.model}
        </span>
        {event.units.mode === "fixture" ? <UsageFixtureBadge /> : null}
      </div>
      <span className="shrink-0 font-medium tabular-nums">{formatUsd(event.costUsd)}</span>
    </div>
    <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
      <span className="min-w-0 truncate tabular-nums">
        <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time> · {formatJobKind(event.jobKind)} ·{" "}
        {formatProvider(event.provider)}
      </span>
      <span className="shrink-0 tabular-nums">{formatCoins(event.coins)}</span>
    </div>
    <div className="text-xs text-muted-foreground">
      <UsageEventUnits units={event.units} layout="inline" />
    </div>
  </li>
);
