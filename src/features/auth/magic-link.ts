import { z } from "zod";

export type MagicLinkResult =
  | { status: "sent" }
  | { status: "error"; message: string }
  | { status: "not_configured" };

export const magicLinkFormSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
});

// GoTrue error codes meaning "no such user" while sign-up is off. They are answered as `sent`
// so the form never reveals whether an email has an account.
const UNKNOWN_USER_CODES: ReadonlySet<string> = new Set(["otp_disabled", "signup_disabled", "user_not_found"]);

const RATE_LIMIT_CODES: ReadonlySet<string> = new Set(["over_email_send_rate_limit", "over_request_rate_limit"]);

export const SEND_FAILED_MESSAGE = "Couldn't send the link. Try again in a moment.";
export const RATE_LIMITED_MESSAGE = "Too many attempts. Wait a minute and try again.";

type OtpError = { code?: string; status?: number } | null;

export const toMagicLinkResult = (error: OtpError): MagicLinkResult => {
  if (!error) return { status: "sent" };
  if (error.code && UNKNOWN_USER_CODES.has(error.code)) return { status: "sent" };
  if ((error.code && RATE_LIMIT_CODES.has(error.code)) || error.status === 429) {
    return { status: "error", message: RATE_LIMITED_MESSAGE };
  }
  return { status: "error", message: SEND_FAILED_MESSAGE };
};
