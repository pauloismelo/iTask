import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requirePageActor } from "@/server/actor";
import { auth } from "@/server/auth";
import { authDb } from "@/server/db";
import { acceptInvitation, hashToken } from "@/server/invitations/accept-invitation";

const mail = vi.hoisted(() => ({ sent: [] as string[], fails: false }));
vi.mock("@/server/email", () => ({
  sendPasswordResetEmail: async (to: string) => {
    if (mail.fails) throw new Error("SMTP is down");
    mail.sent.push(to);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ set() {} }) }));

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const password = "correct horse battery";

async function person(name: string) {
  const token = randomUUID();
  await owner.query(
    `INSERT INTO invitation (id, email, role, token_hash, expires_at)
     VALUES ($1, $2, 'USER', $3, now() + interval '1 day')`,
    [`${name}-${run}`, `${name}-${run}@example.com`, hashToken(token)],
  );
  return acceptInvitation({ token, name, password, privacyNoticeVersion: "test" }, {});
}

// Over HTTP, as the screens do it. A new address each time keeps the attempt limit out of these tests.
function post(path: string, body: object, cookie?: string) {
  const address = [...Array(3)].map(() => Math.floor(Math.random() * 250) + 1).join(".");
  return auth.handler(
    new Request(`${process.env.BETTER_AUTH_URL}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: process.env.BETTER_AUTH_URL!,
        "x-forwarded-for": `10.${address}`,
        ...(cookie && { cookie }),
      },
      body: JSON.stringify(body),
    }),
  );
}

const answer = async (response: Response) => ({ status: response.status, body: await response.json() });
const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

async function auditCount(action: string, column: "actor_id" | "email", value: string) {
  const where = column === "actor_id" ? "actor_id = $2" : "metadata->>'email' = $2";
  const { rows } = await owner.query(`SELECT count(*)::int AS n FROM audit_event WHERE action = $1 AND ${where}`, [
    action,
    value,
  ]);
  return rows[0].n;
}

beforeAll(() => owner.connect());
afterAll(() => owner.end());

describe("failed sign-in", () => {
  it("answers the same for a wrong password, an unknown email and a deactivated person", async () => {
    const active = await person("active");
    const gone = await person("gone");
    await owner.query('UPDATE "user" SET deactivated_at = now() WHERE id = $1', [gone.userId]);
    const unknown = `nobody-${run}@example.com`;

    const answers = [
      await answer(await post("/sign-in/email", { email: active.email, password: "wrong password!" })),
      await answer(await post("/sign-in/email", { email: unknown, password })),
      await answer(await post("/sign-in/email", { email: gone.email, password })),
    ];

    expect(answers[0].status).toBe(401);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
    for (const email of [active.email, unknown, gone.email]) {
      expect(await auditCount("auth.sign_in_failed", "email", email)).toBe(1);
    }
    expect(await authDb.session.count({ where: { userId: gone.userId } })).toBe(0);
  });
});

describe("password recovery", () => {
  const request = (email: string) => post("/request-password-reset", { email, redirectTo: "/reset-password" });

  it("answers the same whether the email exists or not, even when sending fails", async () => {
    const { email } = await person("forgot");
    const known = await answer(await request(email));
    await vi.waitFor(() => expect(mail.sent).toContain(email));

    expect(await answer(await request(`nobody-${run}@example.com`))).toEqual(known);

    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mail.fails = true;
    expect(await answer(await request(email))).toEqual(known);
    mail.fails = false;
    log.mockRestore();
  });

  it("refuses to send people to another site", async () => {
    const { email } = await person("redirect");
    const response = await post("/request-password-reset", { email, redirectTo: "https://evil.example.com" });

    expect(response.status).toBe(403);
  });
});

describe("changing the password", () => {
  const change = (cookie: string, currentPassword: string, newPassword: string) =>
    post("/change-password", { currentPassword, newPassword, revokeOtherSessions: true }, cookie);

  it("records it and ends the other sessions", async () => {
    const { userId, email } = await person("change");
    await post("/sign-in/email", { email, password });
    const cookie = cookieOf(await post("/sign-in/email", { email, password }));

    expect((await change(cookie, password, "a brand new password")).status).toBe(200);
    expect(await auditCount("auth.password_changed", "actor_id", userId)).toBe(1);
    expect(await authDb.session.count({ where: { userId } })).toBe(1);
  });

  it.each([
    ["a wrong current password", "not my password", "a brand new password", "INVALID_PASSWORD"],
    ["11 characters", password, "a".repeat(11), "PASSWORD_TOO_SHORT"],
    ["129 characters", password, "a".repeat(129), "PASSWORD_TOO_LONG"],
  ])("refuses %s and records nothing", async (name, current, next, code) => {
    const { userId, email } = await person(`refused-${name.replaceAll(" ", "-")}`);
    const cookie = cookieOf(await post("/sign-in/email", { email, password }));

    const response = await change(cookie, current, next);

    expect((await response.json()).code).toBe(code);
    expect(await auditCount("auth.password_changed", "actor_id", userId)).toBe(0);
  });
});

describe("signing out", () => {
  it("ends the session and records it", async () => {
    const { userId, email } = await person("leaving");
    const cookie = cookieOf(await post("/sign-in/email", { email, password }));

    expect((await post("/sign-out", {}, cookie)).status).toBe(200);
    expect(await auditCount("auth.signed_out", "actor_id", userId)).toBe(1);
    expect(await authDb.session.count({ where: { userId } })).toBe(0);
  });
});

describe("requirePageActor", () => {
  it("redirects to sign-in without a session", async () => {
    await expect(requirePageActor()).rejects.toMatchObject({ digest: expect.stringContaining(";/sign-in;") });
  });
});
