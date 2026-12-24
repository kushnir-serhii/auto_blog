"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDownIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { brandHref } from "@/features/brands/format";
import { FOCUS_MAX } from "@/features/scout/focus";
import { SearchNowStatus } from "@/features/scout/search-now-status";
import { SEARCH_MESSAGES } from "@/features/scout/search-now-state";
import { useScoutSearch } from "@/features/scout/use-scout-search";
import { focusCounter, focusLeftMessage, newTopicsHref, TOPICS_SEARCH_ID } from "@/features/topics/format";
import type { TopicsParams } from "@/features/topics/format";
import { OPEN_TOPICS_SEARCH_EVENT } from "@/features/topics/open-topics-search";
import { cn } from "@/lib/utils";

export type SearchPanelBrand = {
  id: string;
  name: string;
  // Sources in the saved schedule; 0 = the brand can search only with a focus.
  sourceCount: number;
};

type TopicsSearchPanelProps = {
  // At least one (the page shows "No brands yet" otherwise).
  brands: readonly SearchPanelBrand[];
  // The filtered brand, else the first one (null reads as the first one).
  defaultBrandId: string | null;
  // The list on screen, to tell whether new topics show without a link.
  view: TopicsParams;
};

const ANNOUNCE_DELAY_MS = 800;

// "Search for topics" (006 slice 4): one scout run for a brand, with an optional focus for this run
// only. Collapsed behind a button on mobile, always open from `sm` up. Same status flow as Search now
// on the brand page (useScoutSearch); the page refreshes when the run ends, so the New tab shows the
// new topics first.
export const TopicsSearchPanel = ({ brands, defaultBrandId, view }: TopicsSearchPanelProps) => {
  const ids = { brand: useId(), focus: useId(), hint: useId(), limit: useId(), sources: useId() };
  const focusRef = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(defaultBrandId);
  const [shownDefault, setShownDefault] = useState(defaultBrandId);
  const [focus, setFocus] = useState("");
  const [searched, setSearched] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const search = useScoutSearch();

  // A new brand filter in the URL moves the panel's default along (not during a search).
  if (shownDefault !== defaultBrandId && !search.busy) {
    setShownDefault(defaultBrandId);
    setSelected(defaultBrandId);
  }

  const brand = brands.find((item) => item.id === selected) ?? brands[0];
  const trimmed = focus.trim();
  const noSources = (brand?.sourceCount ?? 0) === 0;
  const needsFocus = noSources && trimmed === "";
  const focusInvalid = search.view.status === "error" && search.view.message === SEARCH_MESSAGES.focusTooLong;

  // The empty state's "Search for topics" opens the panel and moves focus to the focus field.
  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      requestAnimationFrame(() => focusRef.current?.focus());
    };
    window.addEventListener(OPEN_TOPICS_SEARCH_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TOPICS_SEARCH_EVENT, onOpen);
  }, []);

  // Characters left, announced after typing pauses and only near the limit.
  useEffect(() => {
    const timer = setTimeout(() => setAnnouncement(focusLeftMessage(focus.length, FOCUS_MAX)), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focus]);

  if (!brand) return null;

  const run = () => {
    if (needsFocus) return;
    setSearched(brand.id);
    search.start(brand.id, trimmed === "" ? undefined : trimmed);
  };

  const foundHref = searched ? newTopicsHref(view, searched) : null;
  const describedBy = [ids.hint, ids.limit, noSources ? ids.sources : null].filter(Boolean).join(" ");

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="w-full justify-between sm:hidden"
        aria-expanded={open}
        aria-controls={TOPICS_SEARCH_ID}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="flex items-center gap-2">
          <SearchIcon aria-hidden />
          Search for topics
        </span>
        <ChevronDownIcon aria-hidden className={cn("transition-transform", open && "rotate-180")} />
      </Button>

      <section
        id={TOPICS_SEARCH_ID}
        aria-label="Search for topics"
        className={cn(
          "scroll-mt-4 flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10",
          open ? "flex" : "hidden sm:flex",
        )}
      >
        <h2 className="hidden font-heading text-base font-semibold sm:block">Search for topics</h2>

        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            run();
          }}
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-start">
            <div className="flex flex-col gap-2 md:w-56 md:shrink-0">
              <Label htmlFor={ids.brand}>Brand</Label>
              <NativeSelect
                id={ids.brand}
                className="w-full"
                value={brand.id}
                disabled={search.busy}
                onChange={(event) => {
                  setSelected(event.target.value);
                  search.reset();
                }}
              >
                {brands.map((item) => (
                  <NativeSelectOption key={item.id} value={item.id}>
                    {item.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor={ids.focus}>
                  Focus <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <span aria-hidden className="text-xs tabular-nums text-muted-foreground">
                  {focusCounter(focus.length, FOCUS_MAX)}
                </span>
              </div>
              <Textarea
                ref={focusRef}
                id={ids.focus}
                rows={2}
                maxLength={FOCUS_MAX}
                value={focus}
                aria-describedby={describedBy}
                aria-invalid={focusInvalid || undefined}
                className="min-h-20 wrap-anywhere"
                onChange={(event) => setFocus(event.target.value)}
              />
              <p id={ids.hint} className="text-sm text-muted-foreground">
                Steers this search only, e.g. &lsquo;sleep and screens&rsquo;
              </p>
              <span id={ids.limit} className="sr-only">
                Up to {FOCUS_MAX} characters.
              </span>
              <span aria-live="polite" className="sr-only">
                {announcement}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Button
              type="submit"
              disabled={search.busy || needsFocus}
              aria-describedby={noSources ? ids.sources : undefined}
              className="w-full sm:w-auto"
            >
              {search.busy ? <Loader2Icon aria-hidden className="animate-spin" /> : <SearchIcon aria-hidden />}
              Search
            </Button>
            {noSources ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
                <p id={ids.sources} className="min-w-0 wrap-anywhere text-muted-foreground">
                  {brand.name} has no sources yet. Add a focus to search.
                </p>
                <Link
                  href={brandHref(brand.id)}
                  className="inline-flex min-h-touch items-center font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Add sources
                </Link>
              </div>
            ) : null}
          </div>
        </form>

        <SearchNowStatus
          view={search.view}
          onRetry={run}
          foundLink={foundHref ? { href: foundHref, label: "Show new topics" } : null}
        />
      </section>
    </div>
  );
};
