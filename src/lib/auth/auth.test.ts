import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AFTER_SIGN_IN_PATH,
  buildAuthCallbackUrl,
  buildLoginErrorPath,
  getRequestOrigin,
  safeNextPath,
} from "@/lib/auth/redirects";
import { InsufficientRoleError, assertRole, hasRole } from "@/lib/auth/roles";
import type { AppRole } from "@/lib/auth/roles";

// `server-only` throws outside the react-server condition; Vitest runs plain Node.
vi.mock("server-only", () => ({}));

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

// Fake server client: getClaims + profiles.select("role").eq().maybeSingle().
type FakeSession = { sub: string; email: string; role: AppRole } | null;
let session: FakeSession = null;
const fakeClient = {
  auth: {
    getClaims: async () =>
      session
        ? { data: { claims: { sub: session.sub, email: session.email } }, error: null }
        : { data: null, error: new Error("Auth session missing!") },
  },
  from: () => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: session ? { role: session.role } : null, error: null }),
      }),
    }),
  }),
};
const createClientMock = vi.fn(async (): Promise<typeof fakeClient | null> => fakeClient);
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: createClientMock }));

const { getCurrentUser, requireRole, requireUser } = await import("@/lib/auth/current-user");

const ROLES = ["user", "admin", "super_admin"] as const satisfies readonly AppRole[];

describe("role hierarchy", () => {
  it("user passes only user checks", () => {
    expect(hasRole("user", "user")).toBe(true);
    expect(hasRole("user", "admin")).toBe(false);
    expect(hasRole("user", "super_admin")).toBe(false);
  });

  it("admin passes user and admin, not super_admin", () => {
    expect(hasRole("admin", "user")).toBe(true);
    expect(hasRole("admin", "admin")).toBe(true);
    expect(hasRole("admin", "super_admin")).toBe(false);
  });

  it("super_admin passes everything", () => {
    for (const required of ROLES) expect(hasRole("super_admin", required)).toBe(true);
  });

  it("assertRole throws InsufficientRoleError for a user on an admin check", () => {
    expect(() => assertRole("user", "admin")).toThrow(InsufficientRoleError);
    expect(() => assertRole("super_admin", "admin")).not.toThrow();
  });
});

describe("current user guards", () => {
  beforeEach(() => {
    session = null;
    createClientMock.mockImplementation(async () => fakeClient);
  });

  it("requireRole rejects a `user` for an admin-only check", async () => {
    session = { sub: "u1", email: "u1@example.test", role: "user" };
    await expect(requireRole("admin")).rejects.toBeInstanceOf(InsufficientRoleError);
  });

  it("requireRole passes a super_admin for every check", async () => {
    session = { sub: "o1", email: "owner@example.test", role: "super_admin" };
    for (const role of ROLES) {
      await expect(requireRole(role)).resolves.toMatchObject({ id: "o1", role: "super_admin" });
    }
  });

  it("requireUser and requireRole redirect to /login without a session", async () => {
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });
    await expect(requireRole("user")).rejects.toMatchObject({ url: "/login" });
  });

  it("getCurrentUser returns the user with the profile role", async () => {
    session = { sub: "a1", email: "a1@example.test", role: "admin" };
    await expect(getCurrentUser()).resolves.toEqual({ id: "a1", email: "a1@example.test", role: "admin" });
  });

  it("getCurrentUser returns null when Supabase is not configured", async () => {
    createClientMock.mockImplementation(async () => null);
    await expect(getCurrentUser()).resolves.toBeNull();
  });
});

describe("safeNextPath", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeNextPath("/topics")).toBe("/topics");
    expect(safeNextPath("/drafts?status=approved#top")).toBe("/drafts?status=approved#top");
  });

  it.each([
    null,
    undefined,
    "",
    "topics",
    "//evil.example",
    "/\\evil.example",
    "https://evil.example/topics",
    "javascript:alert(1)",
    "/\t/evil.example",
    "/topics\nSet-Cookie:x",
  ])("falls back to /topics for %j", (next) => {
    expect(safeNextPath(next)).toBe(AFTER_SIGN_IN_PATH);
  });
});

describe("getRequestOrigin", () => {
  const headersOf = (values: Record<string, string>) => new Headers(values);

  it("prefers the Origin header", () => {
    expect(getRequestOrigin(headersOf({ origin: "http://localhost:3000", host: "other:1" }))).toBe(
      "http://localhost:3000",
    );
  });

  it("falls back to forwarded host and proto, then host", () => {
    expect(
      getRequestOrigin(headersOf({ "x-forwarded-host": "app.example, proxy", "x-forwarded-proto": "https", host: "x" })),
    ).toBe("https://app.example");
    expect(getRequestOrigin(headersOf({ host: "127.0.0.1:3000" }))).toBe("http://127.0.0.1:3000");
  });

  it("ignores a non-http Origin and returns null without any host", () => {
    expect(getRequestOrigin(headersOf({ origin: "null", host: "127.0.0.1:3199" }))).toBe("http://127.0.0.1:3199");
    expect(getRequestOrigin(headersOf({}))).toBeNull();
  });
});

describe("callback and login URLs", () => {
  it("builds the callback URL with a safe relative next", () => {
    expect(buildAuthCallbackUrl("http://localhost:3000")).toBe("http://localhost:3000/auth/callback?next=%2Ftopics");
    expect(buildAuthCallbackUrl("http://localhost:3000", "https://evil.example")).toBe(
      "http://localhost:3000/auth/callback?next=%2Ftopics",
    );
  });

  it("builds the login error path", () => {
    expect(buildLoginErrorPath("link_invalid")).toBe("/login?error=link_invalid");
  });
});
