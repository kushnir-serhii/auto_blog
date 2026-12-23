"use client";

import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOPICS_SEARCH_ID } from "@/features/topics/format";
import { openTopicsSearch } from "@/features/topics/open-topics-search";

// "Search for topics" in the New tab's empty state: opens the panel (collapsed on mobile) and moves
// focus into it. Without JS it's a plain link to the panel.
export const TopicsSearchLink = () => (
  <Button asChild>
    <a
      href={`#${TOPICS_SEARCH_ID}`}
      onClick={(event) => {
        event.preventDefault();
        openTopicsSearch();
      }}
    >
      <SearchIcon aria-hidden />
      Search for topics
    </a>
  </Button>
);
