import Link from "next/link";
import { SparklesIcon } from "lucide-react";

export const BrandMark = () => (
  <Link
    href="/topics"
    className="flex min-h-touch items-center gap-2 rounded-lg font-heading text-base font-semibold"
  >
    <span
      aria-hidden
      className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
    >
      <SparklesIcon className="size-4" />
    </span>
    Auto blog
  </Link>
);
