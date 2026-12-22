import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  children?: ReactNode;
};

export const EmptyState = ({ icon: Icon, title, description, action, children }: EmptyStateProps) => (
  <section className="flex flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-12 text-center">
    <span
      aria-hidden
      className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground"
    >
      <Icon className="size-6" />
    </span>
    <div className="max-w-sm space-y-1">
      <h2 className="font-heading text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
    {children}
    {action ? <div className="flex flex-wrap justify-center gap-2">{action}</div> : null}
  </section>
);
