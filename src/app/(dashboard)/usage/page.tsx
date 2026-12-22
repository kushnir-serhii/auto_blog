import type { Metadata } from "next";
import Link from "next/link";
import { GaugeIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Usage" };

const UsagePage = () => (
  <>
    <PageHeader title="Usage" description="What each run cost, in coins and USD." />
    <EmptyState
      icon={GaugeIcon}
      title="No usage yet"
      description="Every paid API call shows up here with its real cost."
      action={
        <Button asChild variant="outline">
          <Link href="/topics">Browse topics</Link>
        </Button>
      }
    >
      <dl className="grid w-full max-w-xs grid-cols-2 gap-2 text-left">
        <div className="rounded-lg bg-muted px-3 py-2">
          <dt className="text-xs text-muted-foreground">This month</dt>
          <dd className="text-lg font-semibold tabular-nums">0 coins</dd>
        </div>
        <div className="rounded-lg bg-muted px-3 py-2">
          <dt className="text-xs text-muted-foreground">Provider cost</dt>
          <dd className="text-lg font-semibold tabular-nums">$0.00</dd>
        </div>
      </dl>
    </EmptyState>
  </>
);

export default UsagePage;
