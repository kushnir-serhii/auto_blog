import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `server-only` throws outside the react-server condition; Vitest runs plain Node.
vi.mock("server-only", () => ({}));

const cookieStore = { getAll: vi.fn(() => []), set: vi.fn() };
const cookiesMock = vi.fn(async () => cookieStore);
vi.mock("next/headers", () => ({ cookies: cookiesMock }));
// connection() needs a Next.js request scope; spied so tests can check when it is (not) awaited.
// Hoisted: the static next/server import above loads the mock before module code runs.
const { connectionMock } = vi.hoisted(() => ({ connectionMock: vi.fn(async () => undefined) }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: connectionMock,
}));

const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
const { createSupabaseServerClient } = await import("@/lib/supabase/server");
const { updateSession } = await import("@/lib/supabase/update-session");

const SUPABASE_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

const stubValidEnv = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
};

describe("supabase clients", () => {
  beforeEach(() => {
    for (const name of SUPABASE_VARS) vi.stubEnv(name, undefined);
    cookiesMock.mockClear();
    connectionMock.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("with empty env", () => {
    it("server, browser and admin factories return null without throwing", async () => {
      await expect(createSupabaseServerClient()).resolves.toBeNull();
      expect(createSupabaseBrowserClient()).toBeNull();
      expect(createSupabaseAdminClient()).toBeNull();
    });

    it("server factory does not touch cookies or connection() (keeps routes static)", async () => {
      await createSupabaseServerClient();
      expect(cookiesMock).not.toHaveBeenCalled();
      expect(connectionMock).not.toHaveBeenCalled();
    });

    it("updateSession passes the request through without cookies", async () => {
      const response = await updateSession(new NextRequest("http://localhost/topics"));
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("set-cookie")).toBeNull();
    });

    it("updateSession never redirects without env, even when asked to", async () => {
      const response = await updateSession(new NextRequest("http://localhost/topics"), {
        redirectSignedOutTo: "/login",
      });
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("location")).toBeNull();
    });
  });

  describe("with invalid env", () => {
    beforeEach(() => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not-a-url");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    });

    const message = "Invalid Supabase env: NEXT_PUBLIC_SUPABASE_URL must be a valid URL";

    it("server factory throws a clear error", async () => {
      await expect(createSupabaseServerClient()).rejects.toThrow(message);
    });

    it("browser factory throws a clear error", () => {
      expect(() => createSupabaseBrowserClient()).toThrow(message);
    });

    it("admin factory throws a clear error", () => {
      expect(() => createSupabaseAdminClient()).toThrow(message);
    });

    it("names a missing var when only part of the group is set", () => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", undefined);
      expect(() => createSupabaseBrowserClient()).toThrow(
        "Invalid Supabase env: NEXT_PUBLIC_SUPABASE_ANON_KEY is missing",
      );
    });
  });

  describe("with valid env", () => {
    beforeEach(stubValidEnv);

    it("server factory builds a client from the request cookies", async () => {
      const client = await createSupabaseServerClient();
      expect(client).not.toBeNull();
      expect(cookiesMock).toHaveBeenCalledOnce();
      // Waits for a real request first: supabase-js reads Date.now() while loading the session.
      expect(connectionMock).toHaveBeenCalledOnce();
    });

    it("updateSession redirects a request without a session (307 to /login)", async () => {
      const response = await updateSession(new NextRequest("http://localhost/topics"), {
        redirectSignedOutTo: "/login",
      });
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("http://localhost/login");
    });

    it("updateSession passes through without a session when no redirect is asked", async () => {
      const response = await updateSession(new NextRequest("http://localhost/topics"));
      expect(response.headers.get("x-middleware-next")).toBe("1");
    });

    it("admin factory returns null without a service role key", () => {
      expect(createSupabaseAdminClient()).toBeNull();
    });

    it("admin factory builds a client with the service role key", () => {
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
      expect(createSupabaseAdminClient()).not.toBeNull();
    });
  });
});
