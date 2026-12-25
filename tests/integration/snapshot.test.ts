// What a screen reads is of one instant, whatever others change meanwhile.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { type Actor, authDb } from "@/server/db";
import { listTickets } from "@/server/tickets/service";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const ws = `race-${randomUUID().slice(0, 8)}`;
const board = `${ws}-board`;
const tina: Actor = { id: `${ws}-tina`, meta: {} };

beforeAll(async () => {
  await owner.connect();
  await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@x.io', 'TECHNICAL')`, [
    tina.id,
  ]);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, tina.id]);
  await owner.query("INSERT INTO board (id, workspace_id, name, position) VALUES ($1, $2, $1, 0)", [board, ws]);
  await owner.query(
    "INSERT INTO board_group (id, workspace_id, board_id, name, color, position) VALUES ($1||'-g', $2, $1, 'g', 'blue', 0)",
    [board, ws],
  );
  await owner.query(
    "INSERT INTO board_status (id, workspace_id, board_id, name, color, meaning, position) VALUES ($1||'-n', $2, $1, 'New', 'gray', 'NEW', 0)",
    [board, ws],
  );
  await owner.query(
    "INSERT INTO board_column (id, workspace_id, board_id, name, type, position) VALUES ($1||'-c', $2, $1, 'c', 'TEXT', 0)",
    [board, ws],
  );
  await owner.query(
    `INSERT INTO ticket (id, workspace_id, board_id, group_id, status_id, requester_id, title)
    SELECT $1||'-t'||i, $2, $1, $1||'-g', $1||'-n', $3, 't' FROM generate_series(1,200) i`,
    [board, ws, tina.id],
  );
  await owner.query(
    `INSERT INTO ticket_value (ticket_id, column_id, workspace_id, board_id, text_value)
    SELECT $1||'-t'||i, $1||'-c', $2, $1, 'v' FROM generate_series(1,200) i`,
    [board, ws],
  );
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

it("reads a board while a column is removed and put back", async () => {
  let reading = true;
  const flip = (async () => {
    while (reading)
      await owner.query(
        "UPDATE board_column SET deleted_at = CASE WHEN deleted_at IS NULL THEN now() END WHERE id = $1",
        [`${board}-c`],
      );
  })();
  const failures = new Set<string>();
  for (let i = 0; i < 150; i++) await listTickets(tina, ws, board).catch((e: Error) => failures.add(e.message));
  reading = false;
  await flip;
  expect([...failures]).toEqual([]);
}, 120_000);
