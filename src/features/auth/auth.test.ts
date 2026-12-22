import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RATE_LIMITED_MESSAGE,
  SEND_FAILED_MESSAGE,
  magicLinkFormSchema,
  toMagicLinkResult,
} from "@/features/auth/magic-link";
import { createLocalServiceClient, getLocalDbConfig, isLocalDbReachable } from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";

// Unit tests for the magic-link result mapping, plus the real flow against the local Supabase
// stack (action → Mailpit → /auth/callback → session → sign-out); those skip when it's down.

vi.mock("server-only", () => ({}));

// In-memory cookie jar standing in for next/headers cookies() across "requests".
type Cookie = { name: string; value: string };
const jar = new Map<string, string>();
const cookieStore = {
  getAll: (): Cookie[] => [...jar].map(([name, value]) => ({ name, value })),
  set: (name: string, value: string, options?: { maxAge?: number }) => {
    if (value === "" || options?.maxAge === 0) jar.delete(name);
    else jar.set(name, value);
  },
};
let requestHeaders = new Headers();
vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  headers: async () => requestHeaders,
}));
// connection() needs a Next.js request scope; outside one it throws, so it resolves like in a request.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => undefined,
}));

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`redirect ${url}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));

const { sendMagicLink, signOut } = await import("@/features/auth/actions");
const { GET: callback } = await import("@/app/auth/callback/route");
const { getCurrentUser } = await import("@/lib/auth/current-user");

const formWith = (email: string) => {
  const form = new FormData();
  form.set("email", email);
  return form;
};

describe("magic link result", () => {
  it("maps no error and unknown-user errors to sent", () => {
    expect(toMagicLinkResult(null)).toEqual({ status: "sent" });
    for (const code of ["otp_disabled", "signup_disabled", "user_not_found"]) {
      expect(toMagicLinkResult({ code, status: 422 })).toEqual({ status: "sent" });
    }
  });

  it("maps rate limits and other errors to generic messages", () => {
    expect(toMagicLinkResult({ code: "over_email_send_rate_limit", status: 429 })).toEqual({
      status: "error",
      message: RATE_LIMITED_MESSAGE,
    });
    expect(toMagicLinkResult({ code: "unexpected_failure", status: 500 })).toEqual({
      status: "error",
      message: SEND_FAILED_MESSAGE,
    });
  });

  it("normalizes and validates the email", () => {
    expect(magicLinkFormSchema.parse({ email: "  Owner@Example.TEST " }).email).toBe("owner@example.test");
    expect(magicLinkFormSchema.safeParse({ email: "nope" }).success).toBe(false);
  });
});

describe("sendMagicLink without Supabase env", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", undefined);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
  });

  it("returns not_configured for a valid email and error for an invalid one", async () => {
    await expect(sendMagicLink(formWith("owner@example.test"))).resolves.toEqual({ status: "not_configured" });
    await expect(sendMagicLink(formWith("not-an-email"))).resolves.toMatchObject({ status: "error" });
  });

  it("callback redirects to /login?error=not_configured", async () => {
    const response = await callback(new NextRequest("http://localhost:3000/auth/callback?code=abc"));
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?error=not_configured");
  });

  it("signOut still redirects to /login", async () => {
    await expect(signOut()).rejects.toMatchObject({ url: "/login" });
  });
});

const config = getLocalDbConfig();
const dbReachable = await isLocalDbReachable(config);

const MAILPIT_URL = "http://127.0.0.1:55324";
const mailpitReachable = await fetch(`${MAILPIT_URL}/api/v1/info`, { signal: AbortSignal.timeout(1000) })
  .then((response) => response.ok)
  .catch(() => false);

type MailpitSearch = { messages: Array<{ ID: string }> };
type MailpitMessage = { Text: string };

const waitForMessage = async (to: string): Promise<{ id: string; text: string }> => {
  const query = encodeURIComponent(`to:"${to}"`);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const search = (await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`)).json()) as MailpitSearch;
    const first = search.messages[0];
    if (first) {
      const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${first.ID}`)).json()) as MailpitMessage;
      return { id: first.ID, text: message.Text };
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`no email for ${to} in Mailpit`);
};

const countMessages = async (to: string): Promise<number> => {
  const query = encodeURIComponent(`to:"${to}"`);
  const search = (await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`)).json()) as MailpitSearch;
  return search.messages.length;
};

describe.skipIf(!dbReachable)("magic link flow (local DB)", () => {
  let service: LocalDbClient;
  const ownerEmail = `owner-${randomUUID()}@example.test`;
  let ownerId: string | undefined;
  const mailIds: string[] = [];

  beforeAll(async () => {
    service = createLocalServiceClient(config);
    const created = await service.auth.admin.createUser({ email: ownerEmail, email_confirm: true });
    if (created.error || !created.data.user) throw new Error(created.error?.message ?? "no user");
    ownerId = created.data.user.id;
  });

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
    // localhost (not the site_url host 127.0.0.1) so the redirect allow-list in config.toml is exercised.
    requestHeaders = new Headers({ origin: "http://localhost:3000", host: "localhost:3000" });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (ownerId) await service.auth.admin.deleteUser(ownerId);
    if (mailpitReachable && mailIds.length > 0) {
      await fetch(`${MAILPIT_URL}/api/v1/messages`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ IDs: mailIds }),
      });
    }
  });

  it("returns sent for an unknown email (shouldCreateUser: false) and creates no user or email", async () => {
    const unknown = `nobody-${randomUUID()}@example.test`;
    await expect(sendMagicLink(formWith(unknown))).resolves.toEqual({ status: "sent" });

    const users = await service.auth.admin.listUsers({ perPage: 1000 });
    expect(users.data.users.some((user) => user.email === unknown)).toBe(false);
    if (mailpitReachable) expect(await countMessages(unknown)).toBe(0);
  });

  it.skipIf(!mailpitReachable)(
    "signs the owner in from the Mailpit link, then signs out",
    async () => {
      jar.clear();
      await expect(sendMagicLink(formWith(ownerEmail))).resolves.toEqual({ status: "sent" });
      // PKCE: the code verifier cookie must be set by the action, in this browser.
      expect([...jar.keys()].some((name) => name.endsWith("-code-verifier"))).toBe(true);

      const message = await waitForMessage(ownerEmail);
      mailIds.push(message.id);
      const link = /https?:\/\/\S+\/auth\/v1\/verify\?\S+/.exec(message.text)?.[0];
      expect(link).toBeDefined();

      // Supabase verifies the token and redirects to our callback (allow-listed) with ?code=.
      const verified = await fetch(link!, { redirect: "manual" });
      const location = new URL(verified.headers.get("location") ?? "");
      expect(`${location.origin}${location.pathname}`).toBe("http://localhost:3000/auth/callback");
      expect(location.searchParams.get("next")).toBe("/topics");
      expect(location.searchParams.get("code")).toBeTruthy();

      const response = await callback(new NextRequest(location, { headers: { host: location.host } }));
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("http://localhost:3000/topics");
      expect([...jar.keys()].some((name) => name.endsWith("-auth-token") || name.includes("-auth-token."))).toBe(true);

      await expect(getCurrentUser()).resolves.toMatchObject({ id: ownerId, email: ownerEmail, role: "user" });

      await expect(signOut()).rejects.toMatchObject({ url: "/login" });
      expect([...jar.keys()].some((name) => name.includes("-auth-token"))).toBe(false);
    },
    20_000,
  );

  it("callback rejects a bad code and a missing code with /login?error=link_invalid", async () => {
    const headers = { host: "127.0.0.1:3000" };
    const bad = await callback(
      new NextRequest("http://127.0.0.1:3000/auth/callback?code=bogus&next=//evil.example", { headers }),
    );
    expect(bad.headers.get("location")).toBe("http://127.0.0.1:3000/login?error=link_invalid");
    const none = await callback(new NextRequest("http://127.0.0.1:3000/auth/callback", { headers }));
    expect(none.headers.get("location")).toBe("http://127.0.0.1:3000/login?error=link_invalid");
  });
});
