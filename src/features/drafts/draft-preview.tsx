import Markdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ExternalLinkIcon, ImageIcon } from "lucide-react";

type DraftPreviewProps = {
  body: string;
};

const H2 = "mt-8 font-heading text-xl leading-snug font-semibold first:mt-0 wrap-anywhere";
const H3 = "mt-6 font-heading text-lg leading-snug font-semibold first:mt-0 wrap-anywhere";
const H4 = "mt-5 font-heading text-base font-semibold first:mt-0 wrap-anywhere";

// Article markup styled with token utilities (no typography plugin). Links open in a new tab; images
// aren't loaded (posts have no inline images yet, and a preview shouldn't fetch other hosts), they
// show as a labelled link instead. Raw HTML is dropped (skipHtml), unsafe URLs are removed by
// react-markdown's default urlTransform.
const COMPONENTS: Components = {
  h1: ({ children }) => <h2 className={H2}>{children}</h2>,
  h2: ({ children }) => <h2 className={H2}>{children}</h2>,
  h3: ({ children }) => <h3 className={H3}>{children}</h3>,
  h4: ({ children }) => <h4 className={H4}>{children}</h4>,
  h5: ({ children }) => <h5 className={H4}>{children}</h5>,
  h6: ({ children }) => <h6 className={H4}>{children}</h6>,
  p: ({ children }) => <p className="mt-4 leading-7 first:mt-0 wrap-anywhere">{children}</p>,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline underline-offset-4 wrap-anywhere hover:no-underline"
    >
      {children}
      <ExternalLinkIcon aria-hidden className="ml-0.5 inline size-3.5 align-baseline" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ),
  ul: ({ children }) => <ul className="mt-4 list-disc space-y-2 pl-6 first:mt-0">{children}</ul>,
  ol: ({ children }) => <ol className="mt-4 list-decimal space-y-2 pl-6 first:mt-0">{children}</ol>,
  li: ({ children }) => <li className="pl-1 leading-7 wrap-anywhere [&>ol]:mt-2 [&>p]:mt-2 [&>ul]:mt-2">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="mt-4 border-l-2 border-primary pl-4 text-muted-foreground first:mt-0">{children}</blockquote>
  ),
  hr: () => <hr className="my-8 border-border" />,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  code: ({ children }) => <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-sm">{children}</code>,
  pre: ({ children }) => (
    <pre className="mt-4 overflow-x-auto rounded-lg bg-muted p-4 font-mono text-sm leading-6 first:mt-0 [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="mt-4 overflow-x-auto first:mt-0">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border border-border bg-muted px-3 py-2 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-border px-3 py-2 align-top">{children}</td>,
  img: ({ src, alt }) => (
    <span className="mt-4 flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
      <ImageIcon aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">
        Image{alt ? `: ${alt}` : ""}
        {typeof src === "string" && src ? <span className="block font-mono text-xs">{src}</span> : null}
      </span>
    </span>
  ),
};

// The article body as the reader will see it (Markdown + GitHub tables / lists), no raw HTML.
export const DraftPreview = ({ body }: DraftPreviewProps) => (
  <div className="min-w-0 text-base text-foreground">
    <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS} skipHtml>
      {body}
    </Markdown>
  </div>
);
