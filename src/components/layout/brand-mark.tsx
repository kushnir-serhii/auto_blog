import Link from "next/link";
import { SparklesIcon } from "lucide-react";

type BrandMarkProps = {
  // Off on pages outside the shell (sign-in), where the dashboard link would only bounce back.
  linked?: boolean;
};

const BrandIcon = () => (
  <span aria-hidden className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
    <SparklesIcon className="size-4" />
  </span>
);

export const BrandMark = ({ linked = true }: BrandMarkProps) =>
  linked ? (
    <Link href="/topics" className="flex min-h-touch items-center gap-2 rounded-lg font-heading text-base font-semibold">
      <BrandIcon />
      Auto blog
    </Link>
  ) : (
    <span className="flex min-h-touch items-center gap-2 font-heading text-base font-semibold">
      <BrandIcon />
      Auto blog
    </span>
  );
