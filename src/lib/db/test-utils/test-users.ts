import { randomUUID } from "node:crypto";
import { createLocalAnonClient } from "@/lib/db/test-utils/local-db";
import type { LocalDbClient, LocalDbConfig } from "@/lib/db/test-utils/local-db";

export type TestUser = {
  id: string;
  email: string;
  // Anon-key client signed in as this user (the `authenticated` role, RLS applies).
  client: LocalDbClient;
};

// Creates a confirmed user through the admin API and signs them in with a password.
// The email is unique per call so parallel or repeated runs never collide.
export const createTestUser = async (
  service: LocalDbClient,
  config: LocalDbConfig,
  label: string,
): Promise<TestUser> => {
  const email = `rls-${label}-${randomUUID()}@example.test`;
  const password = `pw-${randomUUID()}`;

  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error || !created.data.user) {
    throw new Error(`createUser(${label}) failed: ${created.error?.message ?? "no user"}`);
  }

  const client = createLocalAnonClient(config);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) {
    throw new Error(`signIn(${label}) failed: ${signedIn.error.message}`);
  }

  return { id: created.data.user.id, email, client };
};

// Deleting the auth user cascades to profiles and everything owned through them.
export const deleteTestUsers = async (
  service: LocalDbClient,
  users: ReadonlyArray<TestUser | undefined>,
): Promise<void> => {
  await Promise.all(
    users.flatMap((user) => (user ? [service.auth.admin.deleteUser(user.id)] : [])),
  );
};
