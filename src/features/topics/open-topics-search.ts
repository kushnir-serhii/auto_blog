import { TOPICS_SEARCH_ID } from "@/features/topics/format";

// Lets other parts of the Topics page (the New tab's empty state) open the search panel, which is
// collapsed on mobile. Client-only: call from event handlers.

export const OPEN_TOPICS_SEARCH_EVENT = `${TOPICS_SEARCH_ID}:open`;

export const openTopicsSearch = (): void => {
  window.dispatchEvent(new Event(OPEN_TOPICS_SEARCH_EVENT));
};
