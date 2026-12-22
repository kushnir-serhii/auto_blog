import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, PlusIcon, SparklesIcon } from "lucide-react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import type { Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

// Static class names so Tailwind picks them up.
const SWATCHES = [
  { name: "background", className: "bg-background" },
  { name: "foreground", className: "bg-foreground" },
  { name: "card", className: "bg-card" },
  { name: "muted", className: "bg-muted" },
  { name: "muted-foreground", className: "bg-muted-foreground" },
  { name: "primary", className: "bg-primary" },
  { name: "primary-foreground", className: "bg-primary-foreground" },
  { name: "secondary", className: "bg-secondary" },
  { name: "accent", className: "bg-accent" },
  { name: "accent-foreground", className: "bg-accent-foreground" },
  { name: "destructive", className: "bg-destructive" },
  { name: "border", className: "bg-border" },
  { name: "input", className: "bg-input" },
  { name: "ring", className: "bg-ring" },
] as const;

const TYPE_SCALE = [
  { name: "2xl / semibold", className: "font-heading text-2xl font-semibold tracking-tight", sample: "Page title" },
  { name: "xl / semibold", className: "font-heading text-xl font-semibold", sample: "Section title" },
  { name: "base / semibold", className: "font-heading text-base font-semibold", sample: "Card title" },
  { name: "sm", className: "text-sm", sample: "Body text for lists and cards." },
  { name: "sm / muted", className: "text-sm text-muted-foreground", sample: "Helper and secondary text." },
  { name: "xs / muted", className: "text-xs text-muted-foreground", sample: "Meta: 2 min ago · Reddit" },
  { name: "mono", className: "font-mono text-sm", sample: "topic_id: 7f3c2a" },
] as const;

const THEME_PANELS: readonly { theme: Theme; label: string }[] = [
  { theme: "light", label: "Light" },
  { theme: "dark", label: "Dark" },
];

type ThemePanelProps = {
  theme: Theme;
  label: string;
};

const ThemePanel = ({ theme, label }: ThemePanelProps) => {
  const id = `design-${theme}`;
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn(theme, "flex min-w-0 flex-col gap-8 rounded-2xl border bg-background p-4 text-foreground md:p-6")}
    >
      <h2 id={`${id}-title`} className="font-heading text-xl font-semibold">
        {label}
      </h2>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Colors</h3>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SWATCHES.map((swatch) => (
            <li key={swatch.name} className="flex min-w-0 items-center gap-2">
              <span aria-hidden className={cn("size-8 shrink-0 rounded-md border", swatch.className)} />
              <span className="truncate font-mono text-xs">{swatch.name}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Type</h3>
        <ul className="space-y-3">
          {TYPE_SCALE.map((item) => (
            <li key={item.name} className="min-w-0">
              <p className="text-xs text-muted-foreground">{item.name}</p>
              <p className={cn("break-words", item.className)}>{item.sample}</p>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Buttons</h3>
        <div className="flex flex-wrap gap-2">
          <Button>Approve</Button>
          <Button variant="secondary">Save</Button>
          <Button variant="outline">Edit</Button>
          <Button variant="ghost">Skip</Button>
          <Button variant="destructive">Reject</Button>
          <Button variant="link">Open source</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button size="icon" aria-label="Add topic">
            <PlusIcon aria-hidden />
          </Button>
          <Button disabled>Disabled</Button>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Form</h3>
        <div className="space-y-2">
          <Label htmlFor={`${id}-keyword`}>Keyword</Label>
          <Input id={`${id}-keyword`} placeholder="e.g. sleep anxiety" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-invalid`}>Daily budget (coins)</Label>
          <Input
            id={`${id}-invalid`}
            defaultValue="-5"
            inputMode="numeric"
            aria-invalid
            aria-describedby={`${id}-invalid-error`}
            className="tabular-nums"
          />
          <p id={`${id}-invalid-error`} className="text-sm text-destructive">
            Enter 0 or more.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Badges</h3>
        <div className="flex flex-wrap gap-2">
          <Badge>New</Badge>
          <Badge variant="secondary">Blog</Badge>
          <Badge variant="outline">Instagram</Badge>
          <Badge variant="destructive">Failed</Badge>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Card</h3>
        <Card>
          <CardHeader>
            <CardTitle>Why short walks calm a racing mind</CardTitle>
            <CardDescription>Reddit · r/Anxiety · 2 h ago</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <SparklesIcon aria-hidden />
              Score 8.4
            </Badge>
            <span className="text-sm text-muted-foreground tabular-nums">Draft est. 12 coins · $0.04</span>
          </CardContent>
          <CardFooter className="gap-2">
            <Button size="sm">Write draft</Button>
            <Button size="sm" variant="ghost">
              Skip
            </Button>
          </CardFooter>
        </Card>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Numbers</h3>
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-muted px-3 py-2">
            <dt className="text-xs text-muted-foreground">Coins</dt>
            <dd className="text-lg font-semibold tabular-nums">1,240</dd>
          </div>
          <div className="rounded-lg bg-muted px-3 py-2">
            <dt className="text-xs text-muted-foreground">Cost</dt>
            <dd className="text-lg font-semibold tabular-nums">$11.08</dd>
          </div>
        </dl>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Loading</h3>
        <div aria-hidden className="space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-touch w-full" />
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Separator</h3>
        <Separator />
      </div>
    </section>
  );
};

const DesignPage = () => (
  <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Design system</h1>
        <p className="text-sm text-muted-foreground">Tokens and primitives in both themes. Not indexed.</p>
      </div>
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost">
          <Link href="/topics">
            <ArrowLeftIcon aria-hidden />
            Dashboard
          </Link>
        </Button>
        <ThemeToggle />
      </div>
    </header>
    <div className="grid gap-6 lg:grid-cols-2">
      {THEME_PANELS.map((panel) => (
        <ThemePanel key={panel.theme} theme={panel.theme} label={panel.label} />
      ))}
    </div>
  </main>
);

export default DesignPage;
