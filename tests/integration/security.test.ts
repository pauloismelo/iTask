// Copy to tests/integration/security.test.ts.
// Runs against real Postgres. Needs all three database URLs.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { auth } from "@/server/auth";
import { authDb, recordAudit, runMaintenance, withActor, type Actor } from "@/server/db";
import { acceptInvitation, hashToken } from "@/server/invitations/accept-invitation";

const mail = vi.hoisted(() => ({ resetUrl: "" }));
vi.mock("@/server/email", () => ({
  sendPasswordResetEmail: async (_to: string, url: string) => {
    mail.resetUrl = url;
  },
}));

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: { ip: "203.0.113.7" } });
const admin = actor("admin");
const userA = actor("userA");
const techB = actor("techB");
const password = "correct horse battery";
const privacyNoticeVersion = "test";

async function invite(name: string, options: { expiresIn?: string; role?: string } = {}) {
  const token = randomUUID();
  await owner.query(
    `INSERT INTO invitation (id, email, role, token_hash, expires_at)
     VALUES ($1, $2, $3::"Role", $4, now() + $5::interval)`,
    [id(name), `${id(name)}@example.com`, options.role ?? "USER", hashToken(token), options.expiresIn ?? "1 day"],
  );
  await owner.query("INSERT INTO invitation_workspace VALUES ($1, $2)", [id(name), id("wsA")]);
  return token;
}

async function lastAuditFor(userId: string) {
  const { rows } = await owner.query(
    "SELECT action FROM audit_event WHERE actor_id = $1 ORDER BY occurred_at DESC, id DESC LIMIT 1",
    [userId],
  );
  return rows[0]?.action;
}

beforeAll(async () => {
  await owner.connect();
  for (const [name, role] of [
    ["admin", "ADMIN"],
    ["userA", "USER"],
    ["techB", "TECHNICAL"],
  ]) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $2, $3::"Role")`, [
      id(name),
      `${id(name)}@example.com`,
      role,
    ]);
  }
  for (const ws of ["wsA", "wsB"]) {
    await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [id(ws)]);
  }
  await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2), ($3, $4)", [
    id("wsA"),
    userA.id,
    id("wsB"),
    techB.id,
  ]);
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("company isolation", () => {
  it("shows people only their own companies", async () => {
    const seen = await withActor(userA, (tx) => tx.workspace.findMany());
    expect(seen.map((w) => w.id)).toEqual([id("wsA")]);
  });
  it("hides people from other companies", async () => {
    const found = await withActor(userA, (tx) => tx.user.findUnique({ where: { id: techB.id } }));
    expect(found).toBeNull();
  });
  it("shows Administrators every company", async () => {
    const ids = (await withActor(admin, (tx) => tx.workspace.findMany())).map((w) => w.id);
    expect(ids).toEqual(expect.arrayContaining([id("wsA"), id("wsB")]));
  });
  it("shows nothing to an unknown person", async () => {
    expect(await withActor({ id: "", meta: {} }, (tx) => tx.workspace.findMany())).toEqual([]);
  });
  it("does not leak identity between concurrent requests", async () => {
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        withActor(i % 2 ? userA : techB, async (tx) => (await tx.workspace.findMany()).map((w) => w.id)),
      ),
    );
    results.forEach((ids, i) => expect(ids).toEqual([id(i % 2 ? "wsA" : "wsB")]));
  });
  it("stops people from giving themselves access or a role", async () => {
    await expect(
      withActor(userA, (tx) => tx.workspaceMember.createMany({ data: [{ workspaceId: id("wsB"), userId: userA.id }] })),
    ).rejects.toThrow();
    const changed = await withActor(userA, (tx) =>
      tx.user.updateMany({ where: { id: userA.id }, data: { role: "ADMIN" } }),
    );
    expect(changed.count).toBe(0);
  });
  it("stops the sign-in database role from changing roles", async () => {
    await expect(authDb.user.updateMany({ where: { id: userA.id }, data: { role: "ADMIN" } })).rejects.toThrow();
  });
  it("keeps password hashes and sessions away from the app role", async () => {
    await expect(withActor(admin, (tx) => tx.account.findMany())).rejects.toThrow();
    await expect(withActor(admin, (tx) => tx.session.findMany())).rejects.toThrow();
  });
});

describe("audit log", () => {
  it("lets everyone write but only Administrators read", async () => {
    const entry = { action: "workspace.updated" as const, entityType: "test", entityId: run };
    await withActor(userA, (tx) => recordAudit(tx, userA, entry));
    const where = { entityId: run, action: "workspace.updated" };
    expect(await withActor(userA, (tx) => tx.auditEvent.count({ where }))).toBe(0);
    expect(await withActor(admin, (tx) => tx.auditEvent.count({ where }))).toBe(1);
  });
  it("rolls the change back when the audit entry fails", async () => {
    await expect(
      withActor(admin, async (tx) => {
        await tx.workspace.update({ where: { id: id("wsA") }, data: { name: "changed" } });
        await recordAudit(tx, userA, { action: "workspace.updated", entityType: "test" }); // wrong actor
      }),
    ).rejects.toThrow();
    const ws = await withActor(admin, (tx) => tx.workspace.findUnique({ where: { id: id("wsA") } }));
    expect(ws?.name).toBe(id("wsA"));
  });
  it("cannot be edited or deleted, even by an Administrator", async () => {
    await expect(withActor(admin, (tx) => tx.auditEvent.deleteMany())).rejects.toThrow();
    await expect(withActor(admin, (tx) => tx.auditEvent.updateMany({ data: { action: "x" } }))).rejects.toThrow();
  });
  it("purges views older than 12 months and keeps newer ones", async () => {
    await owner.query(
      `INSERT INTO activity_event (id, actor_id, action, occurred_at)
       VALUES ($1, $3, 'page.viewed', now() - interval '13 months'),
              ($2, $3, 'page.viewed', now() - interval '11 months')`,
      [id("old"), id("recent"), userA.id],
    );
    const { purgedViews } = await runMaintenance();
    expect(purgedViews).toBeGreaterThanOrEqual(1);
    const { rows } = await owner.query("SELECT id FROM activity_event WHERE actor_id = $1", [userA.id]);
    expect(rows.map((r) => r.id)).toEqual([id("recent")]);
  });
});

describe("invitations and sign-in", () => {
  it("blocks public sign-up", async () => {
    await expect(
      auth.api.signUpEmail({ body: { name: "x", email: `${id("x")}@example.com`, password } }),
    ).rejects.toThrow();
  });
  it("accepts once, then the person can sign in, sign out and be deactivated", async () => {
    const token = await invite("new");
    const attempts = await Promise.allSettled([
      acceptInvitation({ token, name: "New", password, privacyNoticeVersion }, {}),
      acceptInvitation({ token, name: "New", password, privacyNoticeVersion }, {}),
    ]);
    const accepted = attempts.filter((a) => a.status === "fulfilled");
    expect(accepted).toHaveLength(1);
    const { userId, email } = accepted[0].value;
    expect(await lastAuditFor(userId)).toBe("invitation.accepted");

    const signIn = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
    expect(signIn.status).toBe(200);
    expect(await lastAuditFor(userId)).toBe("auth.signed_in");

    const me: Actor = { id: userId, meta: {} };
    const mine = await withActor(me, (tx) => tx.workspace.findMany());
    expect(mine.map((w) => w.id)).toEqual([id("wsA")]);

    const cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    await auth.api.signOut({ headers: new Headers({ cookie }) });
    expect(await lastAuditFor(userId)).toBe("auth.signed_out");

    await auth.api.signInEmail({ body: { email, password } });
    await expect(withActor(userA, (tx) => tx.$executeRaw`SELECT app.revoke_sessions(${userId})`)).rejects.toThrow();
    await withActor(admin, async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { deactivatedAt: new Date() } });
      await tx.$executeRaw`SELECT app.revoke_sessions(${userId})`;
    });
    expect(await authDb.session.count({ where: { userId } })).toBe(0);
    await expect(auth.api.signInEmail({ body: { email, password } })).rejects.toThrow();
    expect(await withActor(me, (tx) => tx.workspace.findMany())).toEqual([]);
  });
  it("resets a password, ends other sessions and records it", async () => {
    const token = await invite("reset");
    const { userId, email } = await acceptInvitation({ token, name: "Reset", password, privacyNoticeVersion }, {});
    await auth.api.signInEmail({ body: { email, password } });
    await auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
    await vi.waitFor(() => expect(mail.resetUrl).toContain("/reset-password/"));
    const resetToken = new URL(mail.resetUrl).pathname.split("/").at(-1)!;
    await auth.api.resetPassword({ body: { newPassword: "a brand new password", token: resetToken } });
    expect(await authDb.session.count({ where: { userId } })).toBe(0);
    expect(await lastAuditFor(userId)).toBe("auth.password_reset");
    await expect(auth.api.signInEmail({ body: { email, password } })).rejects.toThrow();
  });
  it("limits repeated sign-in attempts over HTTP", async () => {
    // Counters outlive the run, so the address must not repeat one used seconds ago.
    const ip = `10.${Array.from({ length: 3 }, () => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const attempt = () =>
      auth.handler(
        new Request(`${process.env.BETTER_AUTH_URL}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: process.env.BETTER_AUTH_URL!,
            "x-forwarded-for": ip,
          },
          body: JSON.stringify({ email: `${id("flood")}@example.com`, password: "wrong password" }),
        }),
      );
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await attempt()).status);
    expect(statuses[0]).toBe(401);
    expect(statuses.at(-1)).toBe(429);
  });
  it("records failed sign-ins without the password", async () => {
    const email = `${id("ghost")}@example.com`;
    await expect(auth.api.signInEmail({ body: { email, password: "wrong password" } })).rejects.toThrow();
    const { rows } = await owner.query(
      "SELECT * FROM audit_event WHERE action = 'auth.sign_in_failed' AND metadata->>'email' = $1",
      [email],
    );
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain("wrong password");
  });
  it("rejects an expired invitation", async () => {
    const token = await invite("late", { expiresIn: "-1 minute" });
    await expect(acceptInvitation({ token, name: "Late", password, privacyNoticeVersion }, {})).rejects.toThrow();
  });
});
