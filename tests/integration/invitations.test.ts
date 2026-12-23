import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { authDb } from "@/server/db";
import type { Actor } from "@/server/db";
import { acceptFromLink } from "@/server/invitations/accept-from-link";
import { findOpenInvitation, hashToken } from "@/server/invitations/accept-invitation";
import { createInvitation, listInvitations, resendInvitation, revokeInvitation } from "@/server/invitations/service";

const mail = vi.hoisted(() => ({ sent: [] as { to: string; url: string }[], fails: false }));
vi.mock("@/server/email", () => ({
  sendInvitationEmail: async (to: string, url: string) => {
    if (mail.fails) throw new Error("SMTP is down");
    mail.sent.push({ to, url });
  },
  sendPasswordResetEmail: async () => {},
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
  cookies: async () => ({ set() {} }),
}));

const audit = vi.hoisted(() => ({ fails: false }));
vi.mock("@/server/db", async (importOriginal) => {
  const db = await importOriginal<typeof import("@/server/db")>();
  return {
    ...db,
    recordAudit: (...args: Parameters<typeof db.recordAudit>) => {
      if (audit.fails) throw new Error("audit is down");
      return db.recordAudit(...args);
    },
  };
});

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const address = (name: string) => `${id(name)}@example.com`;
const actor = (name: string): Actor => ({ id: id(name), meta: { ip: "203.0.113.7" } });
const admin = actor("inv-admin");
const password = "correct horse battery";
const companies = [id("inv-a"), id("inv-b")];

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const invitationsFor = (email: string) => rows("SELECT * FROM invitation WHERE email = $1 ORDER BY created_at", email);
const auditFor = (entityId: string, action: string) =>
  rows(
    "SELECT * FROM audit_event WHERE entity_id = $1 AND action = $2 ORDER BY workspace_id NULLS FIRST",
    entityId,
    action,
  );
const tokenSentTo = (email: string) =>
  mail.sent
    .filter((m) => m.to === email)
    .at(-1)!
    .url.split("/invite/")[1];

async function invite(name: string, role = "USER", workspaceIds = companies) {
  const result = await createInvitation(admin, { email: address(name), role, workspaceIds });
  if (!result.ok) throw new Error(result.code);
  return { ...result.data, token: tokenSentTo(address(name)) };
}

beforeAll(async () => {
  await owner.connect();
  for (const [name, role] of [
    ["inv-admin", "ADMIN"],
    ["inv-user", "USER"],
    ["inv-tech", "TECHNICAL"],
  ]) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $2, $3::"Role")`, [
      id(name),
      address(name),
      role,
    ]);
  }
  for (const company of companies) {
    await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [company]);
  }
  await owner.query("INSERT INTO workspace (id, name, time_zone, archived_at) VALUES ($1, $1, 'UTC', now())", [
    id("inv-archived"),
  ]);
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("creating an invitation", () => {
  it("stores only the hash, emails the link and records one entry per company", async () => {
    const created = await invite("create");
    const [stored] = await invitationsFor(address("create"));

    expect(created.emailStatus).toBe("SENT");
    expect(stored).toMatchObject({ role: "USER", invited_by_id: admin.id, email_status: "SENT" });
    expect(Buffer.from(created.token, "base64url")).toHaveLength(32);
    expect(stored.token_hash).toBe(hashToken(created.token));
    const days = (stored.expires_at - stored.created_at) / 86_400_000;
    expect(days).toBeCloseTo(7, 2);

    const entries = await auditFor(created.id, "invitation.created");
    expect(entries.map((e) => e.workspace_id)).toEqual(companies);
    expect(entries[0]).toMatchObject({ actor_id: admin.id, after: { email: address("create"), role: "USER" } });
    expect(JSON.stringify([stored, entries])).not.toContain(created.token);
  });

  it("needs no company for an Administrator, and stores none", async () => {
    const created = await invite("new-admin", "ADMIN");

    expect(await rows("SELECT * FROM invitation_workspace WHERE invitation_id = $1", created.id)).toEqual([]);
    expect((await auditFor(created.id, "invitation.created")).map((e) => e.workspace_id)).toEqual([null]);
  });

  it("stores the email in lowercase", async () => {
    await createInvitation(admin, { email: `  ${address("Case").toUpperCase()} `, role: "ADMIN", workspaceIds: [] });

    expect(await invitationsFor(address("case"))).toHaveLength(1);
  });

  it.each([
    ["an invalid email", { email: "nobody", role: "USER", workspaceIds: companies }, "INVALID_INPUT"],
    ["an unknown role", { email: address("bad"), role: "OWNER", workspaceIds: companies }, "INVALID_INPUT"],
    ["a User without a company", { email: address("bad"), role: "USER", workspaceIds: [] }, "WORKSPACE_REQUIRED"],
    [
      "a Technical without a company",
      { email: address("bad"), role: "TECHNICAL", workspaceIds: [] },
      "WORKSPACE_REQUIRED",
    ],
    ["an unknown company", { email: address("bad"), role: "USER", workspaceIds: ["nope"] }, "INVALID_INPUT"],
    [
      "an archived company",
      { email: address("bad"), role: "USER", workspaceIds: [id("inv-archived")] },
      "INVALID_INPUT",
    ],
  ])("refuses %s", async (_, input, code) => {
    expect(await createInvitation(admin, input)).toEqual({ ok: false, code });
    expect(await invitationsFor(address("bad"))).toEqual([]);
  });

  it("says when the email already has an account, whatever its case", async () => {
    const result = await createInvitation(admin, {
      email: address("inv-user").toUpperCase(),
      role: "ADMIN",
      workspaceIds: [],
    });

    expect(result).toEqual({ ok: false, code: "ACCOUNT_EXISTS" });
  });

  it("offers the pending invitation instead of a second one", async () => {
    const first = await invite("twice");

    expect(await createInvitation(admin, { email: address("twice"), role: "ADMIN", workspaceIds: [] })).toEqual({
      ok: false,
      code: "PENDING_EXISTS",
      invitationId: first.id,
    });
  });

  it("keeps one invitation when two are created at the same moment", async () => {
    const input = { email: address("race"), role: "ADMIN", workspaceIds: [] };
    const results = await Promise.all([createInvitation(admin, input), createInvitation(admin, input)]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await invitationsFor(address("race"))).toHaveLength(1);
  });

  it("creates nothing when the audit entry fails", async () => {
    audit.fails = true;
    await expect(
      createInvitation(admin, { email: address("no-audit"), role: "ADMIN", workspaceIds: [] }),
    ).rejects.toThrow("audit is down");
    audit.fails = false;

    expect(await invitationsFor(address("no-audit"))).toEqual([]);
    expect(mail.sent.filter((m) => m.to === address("no-audit"))).toEqual([]);
  });

  it("keeps the invitation, marked as failed, when the email cannot be sent", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mail.fails = true;
    const result = await createInvitation(admin, { email: address("no-mail"), role: "ADMIN", workspaceIds: [] });
    mail.fails = false;

    expect(result).toMatchObject({ ok: true, data: { emailStatus: "FAILED" } });
    expect(await invitationsFor(address("no-mail"))).toMatchObject([{ email_status: "FAILED" }]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("/invite/");
    log.mockRestore();

    if (!result.ok) return;
    expect(await resendInvitation(admin, result.data.id)).toMatchObject({ ok: true, data: { emailStatus: "SENT" } });
  });
});

describe("resending and revoking", () => {
  it("kills the old link when it sends a new one", async () => {
    const first = await invite("resend");
    await owner.query("UPDATE invitation SET expires_at = now() - interval '1 day' WHERE id = $1", [first.id]);

    expect(await resendInvitation(admin, first.id)).toMatchObject({ ok: true });
    const token = tokenSentTo(address("resend"));

    expect(token).not.toBe(first.token);
    expect(await findOpenInvitation(first.token)).toBeNull();
    expect(await findOpenInvitation(token)).toEqual({ email: address("resend") });
    const entries = await auditFor(first.id, "invitation.resent");
    expect(entries.map((e) => e.workspace_id)).toEqual(companies);
    expect(new Date(entries[0].after.expiresAt) > new Date(entries[0].before.expiresAt)).toBe(true);
  });

  it("revokes, after which the link is dead and cannot be resent", async () => {
    const created = await invite("revoke");

    expect(await revokeInvitation(admin, created.id)).toMatchObject({ ok: true });

    expect(await findOpenInvitation(created.token)).toBeNull();
    expect((await auditFor(created.id, "invitation.revoked")).map((e) => e.workspace_id)).toEqual(companies);
    expect(await resendInvitation(admin, created.id)).toEqual({ ok: false, code: "NOT_OPEN" });
    expect(await revokeInvitation(admin, created.id)).toEqual({ ok: false, code: "NOT_OPEN" });
  });

  it("keeps the invitation open when the audit entry fails", async () => {
    const created = await invite("revoke-audit");
    audit.fails = true;
    await expect(revokeInvitation(admin, created.id)).rejects.toThrow("audit is down");
    await expect(resendInvitation(admin, created.id)).rejects.toThrow("audit is down");
    audit.fails = false;

    expect(await findOpenInvitation(created.token)).not.toBeNull();
  });

  it("records an unknown invitation as not found", async () => {
    await expect(revokeInvitation(admin, id("missing"))).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(await auditFor(id("missing"), "access.denied")).toHaveLength(1);
  });
});

describe("only Administrators", () => {
  it.each(["inv-user", "inv-tech"])("refuses %s on every operation and records it", async (name) => {
    const target = await invite(`target-${name}`);
    const person = actor(name);
    const attempts = [
      () => listInvitations(person),
      () => createInvitation(person, { email: address(`by-${name}`), role: "ADMIN", workspaceIds: [] }),
      () => resendInvitation(person, target.id),
      () => revokeInvitation(person, target.id),
    ];

    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await invitationsFor(address(`by-${name}`))).toEqual([]);
    expect(await findOpenInvitation(target.token)).not.toBeNull();
    const denied = await rows("SELECT 1 FROM audit_event WHERE actor_id = $1 AND action = 'access.denied'", person.id);
    expect(denied).toHaveLength(attempts.length);
  });
});

describe("listing", () => {
  it("shows the state and the companies", async () => {
    const open = await invite("list-open");
    const old = await invite("list-old");
    await owner.query("UPDATE invitation SET expires_at = now() - interval '1 day' WHERE id = $1", [old.id]);

    const list = await listInvitations(admin);

    expect(list.find((i) => i.id === open.id)).toMatchObject({ state: "pending", companies });
    expect(list.find((i) => i.id === old.id)).toMatchObject({ state: "expired" });
    expect(JSON.stringify(list)).not.toContain(hashToken(open.token));
  });
});

describe("accepting a link", () => {
  const accept = (token: string) => acceptFromLink({ token, name: "  New Person ", password });

  it("creates the account, records one entry per company and signs in", async () => {
    const created = await invite("accept");

    expect(await accept(created.token)).toEqual({ ok: true, data: { signedIn: true } });

    const [person] = await rows('SELECT * FROM "user" WHERE email = $1', address("accept"));
    expect(person).toMatchObject({ name: "New Person", role: "USER" });
    const entries = await auditFor(created.id, "invitation.accepted");
    expect(entries.map((e) => e.workspace_id)).toEqual(companies);
    expect(entries[0]).toMatchObject({ actor_id: person.id, ip: "203.0.113.9" });
    expect(entries[0].metadata.privacyNoticeVersion).toBeTruthy();
    expect(await authDb.session.count({ where: { userId: person.id } })).toBe(1);
    expect(await createInvitation(admin, { email: address("accept"), role: "ADMIN", workspaceIds: [] })).toEqual({
      ok: false,
      code: "ACCOUNT_EXISTS",
    });
    expect(await revokeInvitation(admin, created.id)).toEqual({ ok: false, code: "NOT_OPEN" });
  });

  it("gives one answer for an expired, used, revoked or invented link", async () => {
    const expired = await invite("dead-expired");
    await owner.query("UPDATE invitation SET expires_at = now() - interval '1 minute' WHERE id = $1", [expired.id]);
    const used = await invite("dead-used");
    await accept(used.token);
    const revoked = await invite("dead-revoked");
    await revokeInvitation(admin, revoked.id);

    for (const token of [expired.token, used.token, revoked.token, "invented"]) {
      expect(await accept(token)).toEqual({ ok: false, code: "INVALID_INVITATION" });
      expect(await findOpenInvitation(token)).toBeNull();
    }
  });

  it.each([
    ["a short password", { name: "x", password: "short" }],
    ["no name", { name: "  ", password }],
  ])("refuses %s and leaves the link open", async (label, input) => {
    const created = await invite(`input-${label.replaceAll(" ", "-")}`);

    expect(await acceptFromLink({ token: created.token, ...input })).toEqual({ ok: false, code: "INVALID_INPUT" });
    expect(await findOpenInvitation(created.token)).not.toBeNull();
  });
});
