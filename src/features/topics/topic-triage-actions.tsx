import { BookmarkIcon, InboxIcon, Undo2Icon, XIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TRIAGE_ACTIONS } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";

type TopicTriageActionsProps = {
  tab: TopicTab;
  // Id of the card title, so "Save" reads as "Save, <title>".
  describedBy: string;
  // While a Blog draft is being written for this topic.
  disabled?: boolean;
  onMove: (to: TopicTab) => void;
};

const ICONS: Record<TopicTab, LucideIcon> = { saved: BookmarkIcon, skipped: XIcon, new: InboxIcon };

// Save / Skip on New, Skip / Move to New on Saved, Restore on Skipped. Full width halves on a phone.
export const TopicTriageActions = ({ tab, describedBy, disabled = false, onMove }: TopicTriageActionsProps) => (
  <div className="flex gap-2 *:flex-1 sm:*:flex-none">
    {TRIAGE_ACTIONS[tab].map((action, index) => {
      const Icon = tab === "skipped" ? Undo2Icon : ICONS[action.to];
      return (
        <Button
          key={action.to}
          type="button"
          size="sm"
          variant={index === 0 && tab === "new" ? "default" : "outline"}
          aria-describedby={describedBy}
          disabled={disabled}
          onClick={() => onMove(action.to)}
        >
          <Icon aria-hidden />
          {action.label}
        </Button>
      );
    })}
  </div>
);
