import { formatSearches, formatTokens } from "@/features/usage/format";
import type { UsageEventUnits as Units } from "@/lib/db/usage";

type UsageEventUnitsProps = {
  units: Units;
  // stacked: searches on a second line (table cell); inline: one line (phone list).
  layout?: "stacked" | "inline";
};

// "1,234 in · 567 out" plus web searches; "—" when the call reported no tokens.
export const UsageEventUnits = ({ units, layout = "stacked" }: UsageEventUnitsProps) => {
  const { inputTokens, outputTokens, webSearches } = units;
  const hasTokens = inputTokens !== undefined || outputTokens !== undefined;
  if (!hasTokens && !webSearches) return <span>—</span>;
  if (layout === "inline") {
    const parts = [
      ...(hasTokens ? [`${formatTokens(inputTokens)} in`, `${formatTokens(outputTokens)} out`] : []),
      ...(webSearches ? [formatSearches(webSearches)] : []),
    ];
    return <span className="tabular-nums">{parts.join(" · ")}</span>;
  }
  return (
    <span className="flex flex-col tabular-nums">
      {hasTokens ? (
        <span>
          {formatTokens(inputTokens)} in · {formatTokens(outputTokens)} out
        </span>
      ) : null}
      {webSearches ? <span className="text-xs">{formatSearches(webSearches)}</span> : null}
    </span>
  );
};
