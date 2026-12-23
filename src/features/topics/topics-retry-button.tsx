"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Re-runs the server render of the current URL (same tab, brand and page).
export const TopicsRetryButton = () => {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      aria-busy={pending}
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RotateCwIcon aria-hidden className={cn(pending && "animate-spin")} />
      {pending ? "Retrying…" : "Try again"}
    </Button>
  );
};
