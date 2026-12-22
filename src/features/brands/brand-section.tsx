import type { ReactNode } from "react";

type BrandSectionProps = {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
};

// One block of the brand page (Details now; Modules and Schedule in slice 4).
export const BrandSection = ({ id, title, description, children }: BrandSectionProps) => (
  <section
    aria-labelledby={id}
    className="flex min-w-0 flex-col gap-6 rounded-xl bg-card p-4 text-card-foreground ring-1 ring-foreground/10 md:p-6"
  >
    <div className="space-y-1">
      <h2 id={id} className="font-heading text-base font-semibold">
        {title}
      </h2>
      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
    </div>
    {children}
  </section>
);
