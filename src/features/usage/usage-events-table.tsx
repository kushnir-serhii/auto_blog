import { UsageEventCard } from "@/features/usage/usage-event-card";
import { UsageEventRow } from "@/features/usage/usage-event-row";
import type { UsageEventItem } from "@/lib/db/usage";

type UsageEventsTableProps = {
  events: UsageEventItem[];
};

// Table on desktop, stacked list on phones. Both are rendered; CSS shows one.
export const UsageEventsTable = ({ events }: UsageEventsTableProps) => (
  <div className="overflow-hidden rounded-xl border bg-card">
    <table className="hidden w-full table-fixed text-sm lg:table">
      <caption className="sr-only">Paid API calls, newest first</caption>
      <colgroup>
        <col className="w-36" />
        <col className="w-24" />
        <col />
        <col className="w-52" />
        <col className="w-24" />
        <col className="w-28" />
      </colgroup>
      <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
        <tr>
          <th scope="col" className="px-4 py-2 font-medium">
            Time (UTC)
          </th>
          <th scope="col" className="px-4 py-2 font-medium">
            Job
          </th>
          <th scope="col" className="px-4 py-2 font-medium">
            Model
          </th>
          <th scope="col" className="px-4 py-2 text-right font-medium">
            Tokens
          </th>
          <th scope="col" className="px-4 py-2 text-right font-medium">
            Coins
          </th>
          <th scope="col" className="px-4 py-2 text-right font-medium">
            Cost (USD)
          </th>
        </tr>
      </thead>
      <tbody>
        {events.map((event) => (
          <UsageEventRow key={event.id} event={event} />
        ))}
      </tbody>
    </table>
    <ul aria-label="Paid API calls, newest first" className="divide-y lg:hidden">
      {events.map((event) => (
        <UsageEventCard key={event.id} event={event} />
      ))}
    </ul>
  </div>
);
