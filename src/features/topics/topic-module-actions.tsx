import { Button } from "@/components/ui/button";
import type { TopicModuleAction } from "@/features/topics/module-actions";

type TopicModuleActionsProps = {
  actions: readonly TopicModuleAction[];
  describedBy: string;
};

// Slot for module actions (Blog, Instagram…). Renders nothing until a module is built (007 wires the
// first one: each action gets its handler there).
export const TopicModuleActions = ({ actions, describedBy }: TopicModuleActionsProps) => {
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action) => (
        <Button key={action.module} type="button" size="sm" variant="secondary" aria-describedby={describedBy}>
          {action.label}
        </Button>
      ))}
    </div>
  );
};
