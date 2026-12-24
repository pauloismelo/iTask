import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NotSignedInError, requireActor, requireAdmin, requirePageActor } from "@/server/actor";
import { auth } from "@/server/auth";
import { type Actor, withActor } from "@/server/db";
import { AccessDeniedError } from "@/server/errors";
import { acceptInvitation, hashToken } from "@/server/invitations/accept-invitation";

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const password = "correct horse battery";

async function signedInPerson(name: string, role: "USER" | "TECHNICAL" | "ADMIN") {
  const token = randomUUID();
  await owner.query(
    `INSERT INTO invitation (id, email, role, token_hash, expires_at)
     VALUES ($1, $2, $3::"Role", $4, now() + interval '1 day')`,
    [`${name}-${run}`, `${name}-${run}@example.com`, role, hashToken(token)],
  );
  const { userId, email } = await acceptInvitation({ token, name, password, privacyNoticeVersion: "test" }, {});
  const response = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { userId, email, cookie };
}

function sendRequestAs(cookie?: string) {
  request.headers = new Headers({
    "x-forwarded-for": "203.0.113.7, 10.0.0.1",
    "user-agent": "test-browser",
    "x-vercel-id": `req-${run}`,
    ...(cookie && { cookie }),
  });
}

async function denials(actorId: string) {
  const { rows } = await owner.query(
    `SELECT entity_type, entity_id, metadata, ip, user_agent, request_id FROM audit_event
     WHERE actor_id = $1 AND action = 'access.denied' ORDER BY occurred_at`,
    [actorId],
  );
  return rows;
}

let user: Awaited<ReturnType<typeof signedInPerson>>;
let technical: typeof user;
let admin: typeof user;

beforeAll(async () => {
  await owner.connect();
  user = await signedInPerson("actor-user", "USER");
  technical = await signedInPerson("actor-tech", "TECHNICAL");
  admin = await signedInPerson("actor-admin", "ADMIN");
});
beforeEach(() => sendRequestAs());
afterAll(async () => {
  await owner.end();
});

describe("requireActor", () => {
  it("returns the signed-in person as the database has them", async () => {
    sendRequestAs(user.cookie);

    expect(await requireActor()).toEqual({
      id: user.userId,
      name: "actor-user",
      email: user.email,
      role: "USER",
      meta: { ip: "203.0.113.7", userAgent: "test-browser", requestId: `req-${run}` },
    });
  });

  it.each([undefined, "better-auth.session_token=invented.signature"])("rejects the cookie %s", async (cookie) => {
    sendRequestAs(cookie);

    await expect(requireActor()).rejects.toThrow(NotSignedInError);
  });

  it("rejects a deactivated person whose session still exists", async () => {
    const leaver = await signedInPerson("actor-leaver", "ADMIN");
    await owner.query('UPDATE "user" SET deactivated_at = now() WHERE id = $1', [leaver.userId]);
    sendRequestAs(leaver.cookie);

    await expect(requireActor()).rejects.toThrow(NotSignedInError);
    await expect(requireAdmin()).rejects.toThrow(NotSignedInError);
  });
});

describe("the session's expiry", () => {
  const expiry = async (userId: string) =>
    (await owner.query("SELECT max(expires_at) AS at FROM session WHERE user_id = $1", [userId])).rows[0].at as Date;

  it("is pushed forward by what the person does, not by drawing a page", async () => {
    await owner.query("UPDATE session SET expires_at = now() + interval '1 day' WHERE user_id = $1", [user.userId]);
    const before = await expiry(user.userId);
    sendRequestAs(user.cookie);

    await requirePageActor();
    expect(await expiry(user.userId)).toEqual(before);

    await requireActor();
    expect((await expiry(user.userId)).getTime()).toBeGreaterThan(before.getTime());
  });
});

describe("requireAdmin", () => {
  it("lets an Administrator in and records nothing", async () => {
    sendRequestAs(admin.cookie);

    expect((await requireAdmin()).role).toBe("ADMIN");
    expect(await denials(admin.userId)).toEqual([]);
  });

  it.each(["USER", "TECHNICAL"])("refuses a %s and records it", async (role) => {
    const person = role === "USER" ? user : technical;
    sendRequestAs(person.cookie);

    await expect(requireAdmin()).rejects.toMatchObject({ name: "AccessDeniedError", code: "FORBIDDEN" });
    expect(await denials(person.userId)).toEqual([
      {
        entity_type: "administration",
        entity_id: null,
        metadata: { reason: "forbidden" },
        ip: "203.0.113.7",
        user_agent: "test-browser",
        request_id: `req-${run}`,
      },
    ]);
  });
});

describe("a denial inside withActor", () => {
  it("rolls the transaction back, then records the requested record in a new one", async () => {
    const actor: Actor = { id: admin.userId, meta: {} };
    const workspaceId = `denied-${run}`;

    await expect(
      withActor(actor, async (tx) => {
        await tx.workspace.create({ data: { id: workspaceId, name: workspaceId, timeZone: "UTC" } });
        throw new AccessDeniedError({ code: "NOT_FOUND", entityType: "workspace", entityId: "asked-for" });
      }),
    ).rejects.toThrow(AccessDeniedError);

    expect(await withActor(actor, (tx) => tx.workspace.findUnique({ where: { id: workspaceId } }))).toBeNull();
    expect(await denials(admin.userId)).toMatchObject([
      { entity_type: "workspace", entity_id: "asked-for", metadata: { reason: "not_found_or_forbidden" } },
    ]);
  });

  it("is still refused when the entry cannot be written", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const denied = new AccessDeniedError({ code: "FORBIDDEN", entityType: "workspace" });

    // Row-level security refuses an entry without a person.
    await expect(
      withActor({ id: "", meta: {} }, async () => {
        throw denied;
      }),
    ).rejects.toBe(denied);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("does not record other errors", async () => {
    const before = (await denials(technical.userId)).length;

    await expect(
      withActor({ id: technical.userId, meta: {} }, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await denials(technical.userId)).toHaveLength(before);
  });
});
