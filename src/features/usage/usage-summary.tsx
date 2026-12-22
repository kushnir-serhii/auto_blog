import { UsageStatTile } from "@/features/usage/usage-stat-tile";
import { formatCoins, formatCount, formatMonthDay, formatUsd } from "@/features/usage/format";
import type { AppRole } from "@/lib/auth/roles";

export type UsageSummaryData = {
  role: AppRole;
  balance: number;
  monthStart: string;
  costUsd: number;
  coins: number;
  calls: number;
};

type UsageSummaryProps = {
  // null: Supabase not configured, show empty tiles.
  summary: UsageSummaryData | null;
};

const balanceTile = (summary: UsageSummaryData | null) => {
  if (!summary) return { value: "—", hint: "1 coin = $0.01" };
  // super_admin holds and charges still hit the ledger, so the raw balance goes negative: hide it.
  if (summary.role === "super_admin") return { value: "No limit", hint: "Owner — no balance limit" };
  return {
    value: formatCoins(summary.balance),
    hint: summary.balance < 0 ? "Below zero" : "1 coin = $0.01",
  };
};

export const UsageSummary = ({ summary }: UsageSummaryProps) => {
  const balance = balanceTile(summary);
  const since = summary ? ` · since ${formatMonthDay(summary.monthStart)}` : "";

  return (
    <section aria-labelledby="usage-summary-heading" className="space-y-3">
      <h2 id="usage-summary-heading" className="text-sm text-muted-foreground">
        This month (UTC){since}
      </h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <UsageStatTile label="Balance" value={balance.value} hint={balance.hint} tone={summary ? "default" : "muted"} />
        <UsageStatTile label="Coins spent" value={formatCoins(summary?.coins ?? 0)} hint="this month" />
        <UsageStatTile label="Provider cost" value={formatUsd(summary?.costUsd ?? 0)} hint="USD, this month" />
        <UsageStatTile label="Paid calls" value={formatCount(summary?.calls ?? 0)} hint="this month" />
      </dl>
    </section>
  );
};
