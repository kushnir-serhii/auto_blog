import { Badge } from "@/components/ui/badge";

// Marks a call that used fixture output instead of a live API call.
export const UsageFixtureBadge = () => (
  <Badge variant="outline" title="Fixture run: no live API call" className="text-muted-foreground">
    fixture
  </Badge>
);
