import { cn } from "@/lib/utils";

type UsageStatTileProps = {
  label: string;
  value: string;
  hint?: string;
  // Full value for a truncated tile (e.g. a long balance).
  title?: string;
  tone?: "default" | "muted";
};

// One figure in the usage summary. Render inside a <dl>.
export const UsageStatTile = ({ label, value, hint, title, tone = "default" }: UsageStatTileProps) => (
  <div className="min-w-0 rounded-xl border bg-card px-4 py-3">
    <dt className="truncate text-xs text-muted-foreground">{label}</dt>
    <dd
      title={title ?? value}
      className={cn(
        "mt-1 truncate font-heading text-xl font-semibold tabular-nums",
        tone === "muted" && "text-muted-foreground",
      )}
    >
      {value}
    </dd>
    {hint ? <dd className="mt-0.5 text-xs text-pretty text-muted-foreground">{hint}</dd> : null}
  </div>
);
