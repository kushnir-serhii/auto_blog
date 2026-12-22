import { UsageEventUnits } from "@/features/usage/usage-event-units";
import { UsageFixtureBadge } from "@/features/usage/usage-fixture-badge";
import { formatCoins, formatDateTime, formatJobKind, formatProvider, formatUsd } from "@/features/usage/format";
import type { UsageEventItem } from "@/lib/db/usage";

type UsageEventRowProps = {
  event: UsageEventItem;
};

// Desktop table row (lg and up).
export const UsageEventRow = ({ event }: UsageEventRowProps) => (
  <tr className="border-t align-top">
    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums">
      <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
    </td>
    <td className="px-4 py-3 whitespace-nowrap">{formatJobKind(event.jobKind)}</td>
    <td className="max-w-0 px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium" title={event.model}>
          {event.model}
        </span>
        {event.units.mode === "fixture" ? <UsageFixtureBadge /> : null}
      </div>
      <div className="truncate text-xs text-muted-foreground">{formatProvider(event.provider)}</div>
    </td>
    <td className="px-4 py-3 text-right whitespace-nowrap text-muted-foreground">
      <UsageEventUnits units={event.units} />
    </td>
    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatCoins(event.coins)}</td>
    <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">{formatUsd(event.costUsd)}</td>
  </tr>
);
