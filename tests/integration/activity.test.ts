import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/activity/route";
import { recordOpened, recordView } from "@/server/activity/service";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/server/auth", () => ({
  auth: { api: { getSession: async () => (session.userId ? { user: { id: session.userId } } : null) } },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.20", "user-agent": "test-browser" }),
}));
const background = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => background.push(work()) }));

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const [mine, other, archived] = ["ac-mine", "ac-other", "ac-old"].map(id);

async function send(body: unknown, contentType = "application/json") {
  const response = await POST(
    new Request("http://localhost:3000/api/activity", {
      method: "POST",
      headers: { "content-type": contentType },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  await Promise.all(background.splice(0));
  return response.status;
}

const views = async (actorId: string) =>
  (
    await owner.query(
      "SELECT action, workspace_id, path, ip, user_agent, metadata FROM activity_event WHERE actor_id = $1 ORDER BY occurred_at, id",
      [actorId],
    )
  ).rows;

let counter = 0;
beforeEach(async () => {
  const userId = id(`ac-user-${counter++}`);
  await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', 'USER')`, [
    userId,
  ]);
  for (const company of [mine, archived]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [company, userId]);
  }
  session.userId = userId;
});

beforeAll(async () => {
  await owner.connect();
  for (const company of [mine, other]) {
    await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [company]);
  }
  await owner.query("INSERT INTO workspace (id, name, time_zone, archived_at) VALUES ($1, $1, 'UTC', now())", [
    archived,
  ]);
});
afterAll(() => owner.end());

describe("POST /api/activity", () => {
  it("records a page view for the person in the session", async () => {
    const userId = session.userId;

    expect(await send({ path: "/account" })).toBe(204);

    expect(await views(userId)).toEqual([
      {
        action: "page.viewed",
        workspace_id: null,
        path: "/account",
        ip: "203.0.113.20",
        user_agent: "test-browser",
        metadata: null,
      },
    ]);
  });

  it("ignores another person's ID and a company named in the body", async () => {
    const userId = session.userId;

    await send({ path: "/", userId: "someone-else", actorId: "someone-else", workspaceId: other });

    expect(await views(userId)).toMatchObject([{ action: "page.viewed", workspace_id: null }]);
    expect(await views("someone-else")).toEqual([]);
  });

  it("records the company view only for a company the person can access", async () => {
    const userId = session.userId;

    for (const company of [mine, other, archived, "invented"]) await send({ path: `/w/${company}` });

    expect((await views(userId)).map((v) => [v.action, v.workspace_id])).toEqual([
      ["workspace.viewed", mine],
      ["page.viewed", null],
      ["page.viewed", null],
      ["page.viewed", null],
    ]);
  });

  it("never stores query strings or tokens", async () => {
    const userId = session.userId;

    await send({ path: "/invite/SeCrEt-token" });
    await send({ path: "/reset-password?token=SeCrEt-token" });

    expect((await views(userId)).map((v) => v.path)).toEqual(["/invite/[token]", "/reset-password"]);
    expect(JSON.stringify(await views(userId))).not.toContain("SeCrEt");
  });

  it.each([
    ["no path", {}],
    ["an address of another site", { path: "https://evil.example.com" }],
    ["text that is not JSON", "path=/"],
  ])("answers 400 to %s", async (_, body) => {
    expect(await send(body)).toBe(400);
    expect(await views(session.userId)).toEqual([]);
  });

  // A form on another site can post text without asking first; it cannot send JSON.
  it("answers 400 to another content type", async () => {
    expect(await send({ path: "/" }, "text/plain")).toBe(400);
  });

  it("answers 401 without a session or once deactivated", async () => {
    const userId = session.userId;
    await owner.query('UPDATE "user" SET deactivated_at = now() WHERE id = $1', [userId]);
    expect(await send({ path: "/" })).toBe(401);

    session.userId = "";
    expect(await send({ path: "/" })).toBe(401);
    expect(await views(userId)).toEqual([]);
  });
});

describe("recordView", () => {
  it("logs a failed write instead of throwing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    // Row-level security refuses a view without a person.
    await expect(recordView({ id: "", meta: {} }, "/")).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe("opening a board or a ticket", () => {
  it("is written with the record that was opened", async () => {
    const actor = { id: session.userId, meta: { ip: "203.0.113.20", userAgent: "test-browser" } };
    await recordOpened(actor, "ticket.viewed", {
      workspaceId: mine,
      entityType: "ticket",
      entityId: "t-1",
      path: `/w/${mine}/b/b-1/t/t-1`,
    });
    const { rows } = await owner.query(
      "SELECT action, workspace_id, entity_type, entity_id, path, ip, user_agent FROM activity_event WHERE actor_id = $1",
      [actor.id],
    );
    expect(rows).toEqual([
      {
        action: "ticket.viewed",
        workspace_id: mine,
        entity_type: "ticket",
        entity_id: "t-1",
        path: `/w/${mine}/b/b-1/t/t-1`,
        ip: "203.0.113.20",
        user_agent: "test-browser",
      },
    ]);
  });

  it("never fails the page when it cannot be written", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const view = { workspaceId: mine, entityType: "board", entityId: "b-1", path: "/w" } as const;
    await expect(
      recordOpened({ id: "nobody", meta: {} }, "board.viewed", { ...view, entityId: "\0" }),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
