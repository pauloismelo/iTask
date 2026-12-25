// Saving over a value that someone else changed since editing began is refused.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Actor, authDb } from "@/server/db";
import { setValue } from "@/server/tickets/values";
import { updateTicket } from "@/server/tickets/work";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const tina: Actor = { id: id("cf-tina"), meta: {} };
const ws = id("cf");
const board = `${ws}-board`;
const columns = { TEXT: `${ws}-text`, NUMBER: `${ws}-number`, TIMELINE: `${ws}-timeline` };

async function ticket() {
  const ticketId = randomUUID();
  await owner.query(
    `INSERT INTO ticket (id, workspace_id, board_id, group_id, status_id, requester_id, title, description)
     VALUES ($1, $2, $3, $4, $5, $6, 'old', 'text')`,
    [ticketId, ws, board, `${board}-group`, `${board}-new`, tina.id],
  );
  return ticketId;
}

const written = async (ticketId: string) =>
  (await owner.query("SELECT count(*)::int AS n FROM audit_event WHERE entity_id = $1", [ticketId])).rows[0].n;
const titleOf = async (ticketId: string) =>
  (await owner.query("SELECT title FROM ticket WHERE id = $1", [ticketId])).rows[0].title;
const changed = { ok: false, code: "CHANGED" };

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', 'TECHNICAL')`, [
    tina.id,
  ]);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, tina.id]);
  await owner.query("INSERT INTO board (id, workspace_id, name, position) VALUES ($1, $2, $1, 0)", [board, ws]);
  await owner.query(
    "INSERT INTO board_group (id, workspace_id, board_id, name, color, position) VALUES ($1, $2, $3, 'g', 'blue', 0)",
    [`${board}-group`, ws, board],
  );
  await owner.query(
    `INSERT INTO board_status (id, workspace_id, board_id, name, color, meaning, position)
     VALUES ($1, $2, $3, 'New', 'gray', 'NEW', 0)`,
    [`${board}-new`, ws, board],
  );
  for (const [position, [type, column]] of Object.entries(columns).entries()) {
    await owner.query(
      `INSERT INTO board_column (id, workspace_id, board_id, name, type, position)
       VALUES ($1, $2, $3, $1, $4::"ColumnType", $5)`,
      [column, ws, board, type, position],
    );
  }
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe.each(["title", "description"] as const)("the %s", (field) => {
  it("is not saved over a change made since, and nothing is written", async () => {
    const t = await ticket();
    const seen = field === "title" ? "old" : "text";
    await updateTicket(tina, t, { [field]: "theirs" });
    const entries = await written(t);

    expect(await updateTicket(tina, t, { [field]: "mine", expected: { [field]: seen } })).toEqual(changed);
    expect(await written(t)).toBe(entries);
    // Having seen theirs, mine goes through.
    expect(await updateTicket(tina, t, { [field]: "mine", expected: { [field]: "theirs" } })).toMatchObject({
      ok: true,
    });
    expect(await written(t)).toBe(entries + 1);
  });

  it("is not refused when it already says what is being saved", async () => {
    const t = await ticket();
    await updateTicket(tina, t, { [field]: "both" });

    expect(await updateTicket(tina, t, { [field]: "both", expected: { [field]: "older" } })).toMatchObject({
      ok: true,
    });
  });
});

it("lets lists be chosen whatever was seen before, and keeps the title they did not touch", async () => {
  const t = await ticket();
  await updateTicket(tina, t, { title: "theirs" });

  expect(await updateTicket(tina, t, { priority: "HIGH", expected: { title: "old" } })).toMatchObject({ ok: true });
  expect(await titleOf(t)).toBe("theirs");
});

describe.each([
  [columns.TEXT, "", "theirs", "mine"],
  [columns.NUMBER, "", "1.50", "2"],
  [
    columns.TIMELINE,
    { start: "", end: "" },
    { start: "2026-01-01", end: "2026-01-02" },
    { start: "2026-02-01", end: "2026-02-02" },
  ],
] as const)("a typed value of %s", (column, empty, theirs, mine) => {
  it("is not saved over a change made since", async () => {
    const t = await ticket();
    expect(await setValue(tina, t, column, theirs, empty)).toMatchObject({ ok: true });
    const entries = await written(t);

    expect(await setValue(tina, t, column, mine, empty)).toEqual(changed);
    expect(await written(t)).toBe(entries);
    // What was seen is compared as a value, not as it was typed: 1.50 is 1.5.
    expect(await setValue(tina, t, column, mine, theirs)).toMatchObject({ ok: true });
  });
});
