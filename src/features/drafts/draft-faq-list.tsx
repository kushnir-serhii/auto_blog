import type { FaqItem } from "@/features/blog/draft-schema";

type DraftFaqListProps = {
  faq: readonly FaqItem[];
};

// The FAQ as the post shows it under the article (an accordion on the site; all open here).
export const DraftFaqList = ({ faq }: DraftFaqListProps) => (
  <section aria-labelledby="draft-faq-heading" className="rounded-xl bg-card p-4 text-sm ring-1 ring-foreground/10">
    <h2 id="draft-faq-heading" className="font-heading text-base font-semibold">
      FAQ <span className="font-normal text-muted-foreground tabular-nums">({faq.length})</span>
    </h2>
    {faq.length === 0 ? (
      <p className="mt-2 text-muted-foreground">No questions. The post shows no FAQ.</p>
    ) : (
      <dl className="mt-3 flex flex-col gap-4">
        {faq.map((item, index) => (
          <div key={index} className="min-w-0 space-y-1">
            <dt className="font-medium wrap-anywhere">{item.question}</dt>
            <dd className="leading-6 text-muted-foreground wrap-anywhere">{item.answer}</dd>
          </div>
        ))}
      </dl>
    )}
  </section>
);
