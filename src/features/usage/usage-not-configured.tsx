import { UsageEmpty } from "@/features/usage/usage-empty";
import { UsageSummary } from "@/features/usage/usage-summary";

// Static: empty tiles + empty list. The shell banner already says Supabase isn't configured.
export const UsageNotConfigured = () => (
  <>
    <UsageSummary summary={null} />
    <UsageEmpty />
  </>
);
