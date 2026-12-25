// No "server-only" here: tests import this module.
import { z } from "zod";
import { type CellValue, type ColumnType, type StoredFile, VALUE_TEXT_MAX } from "@/lib/column";
import { type Actor, recordAudit, type Tx } from "../db";
import { peopleOf } from "./people";
import { onTicket } from "./work";

const columns = { textValue: true, numberValue: true, dateValue: true, endDate: true } as const;
const stored = { ...columns, person: { select: { id: true, name: true } } } as const;

type Row = {
  textValue: string | null;
  numberValue: { toFixed(): string } | null;
  dateValue: Date | null;
  endDate: Date | null;
  person: { id: string; name: string } | null;
};

const day = (date: Date) => date.toISOString().slice(0, 10);

function cell(type: ColumnType, row: Row): CellValue | null {
  if (type === "TEXT") return row.textValue;
  if (type === "NUMBER") return row.numberValue?.toFixed() ?? null;
  if (type === "PERSON") return row.person;
  if (!row.dateValue) return null;
  if (type === "DATE") return day(row.dateValue);
  return row.endDate ? { start: day(row.dateValue), end: day(row.endDate) } : null;
}

/** The values of these tickets, by ticket and column. Removed columns are left out. */
export async function readValues(tx: Tx, ticket: { id?: string; boardId?: string }) {
  const rows = await tx.ticketValue.findMany({
    where: { ticketId: ticket.id, boardId: ticket.boardId, column: { deletedAt: null } },
    select: { ticketId: true, columnId: true, column: { select: { type: true } }, ...stored },
  });
  const byTicket = new Map<string, Record<string, CellValue>>();
  for (const row of rows) {
    const value = cell(row.column.type, row);
    if (value === null) continue;
    byTicket.set(row.ticketId, { ...byTicket.get(row.ticketId), [row.columnId]: value });
  }

  // A File column's value is its files. A deleted one stays readable to an Administrator: left out.
  const files = await tx.file.findMany({
    where: {
      ticketId: ticket.id,
      column: { boardId: ticket.boardId, deletedAt: null },
      readyAt: { not: null },
      deletedAt: null,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, name: true, size: true, ticketId: true, columnId: true },
  });
  for (const { ticketId, columnId, ...file } of files) {
    const values = byTicket.get(ticketId!) ?? {};
    const before = (values[columnId!] ?? []) as StoredFile[];
    byTicket.set(ticketId!, { ...values, [columnId!]: [...before, file] });
  }
  return byTicket;
}

const date = z.iso.date();
// Digits only, so nothing is rounded without saying so.
const number = z
  .string()
  .trim()
  .regex(/^-?\d{1,15}(\.\d{1,6})?$/)
  .transform((value) =>
    value
      .replace(/^(-?)0+(?=\d)/, "$1")
      .replace(/(\.\d*?)0+$/, "$1")
      .replace(/\.$/, "")
      .replace(/^-0$/, "0"),
  );
const empty = z.literal("").transform(() => null);
const inputs = {
  TEXT: z
    .string()
    .trim()
    .max(VALUE_TEXT_MAX)
    .transform((value) => value || null),
  NUMBER: z.union([empty, number]),
  DATE: z.union([empty, date]),
  PERSON: z
    .string()
    .max(100)
    .transform((value) => value || null),
  TIMELINE: z.union([
    z.object({ start: z.literal(""), end: z.literal("") }).transform(() => null),
    z.object({ start: date, end: date }).refine(({ start, end }) => start <= end),
  ]),
  // Files are added and removed one by one, never set as a value: see files/column.ts.
  FILE: z.never(),
} as const;

/** What the database holds for a value that was accepted. */
function data(type: ColumnType, value: string | { start: string; end: string }) {
  if (typeof value !== "string") return { dateValue: new Date(value.start), endDate: new Date(value.end) };
  if (type === "TEXT") return { textValue: value };
  if (type === "NUMBER") return { numberValue: value };
  if (type === "DATE") return { dateValue: new Date(value) };
  return { personId: value };
}

// A person is compared and recorded by ID.
const plain = (value: CellValue | null) => (value && typeof value === "object" && "id" in value ? value.id : value);

/**
 * Sets or clears one custom column of a ticket. An empty value clears it. A typed one comes with what
 * was there when editing began, so a change the person has not seen is not overwritten.
 */
export async function setValue(actor: Actor, ticketId: string, columnId: string, input: unknown, expected?: unknown) {
  return onTicket(actor, ticketId, "staff", async (tx, ticket) => {
    // Custom columns are of tickets, not of their subitems.
    if (ticket.parentId) return { ok: false, code: "INVALID_INPUT" };
    const column = await tx.boardColumn.findUnique({
      where: { id: columnId, boardId: ticket.boardId, deletedAt: null },
      select: { name: true, type: true },
    });
    if (!column) return { ok: false, code: "INVALID_COLUMN" };
    const parsed = inputs[column.type].safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID_VALUE" };
    const value = parsed.data;

    const key = { ticketId_columnId: { ticketId, columnId } };
    const row = await tx.ticketValue.findUnique({ where: key, select: stored });
    const before = row ? plain(cell(column.type, row)) : null;
    const done = { ok: true, data: { id: ticketId } } as const;
    if (JSON.stringify(before) === JSON.stringify(value)) return done;
    // A choice from a list applies whatever was there.
    if (expected !== undefined && column.type !== "PERSON") {
      const seen = inputs[column.type].safeParse(expected);
      if (!seen.success || JSON.stringify(before) !== JSON.stringify(seen.data)) return { ok: false, code: "CHANGED" };
    }
    if (column.type === "PERSON" && value) {
      const allowed = await peopleOf(tx, ticket.workspaceId, value as string);
      if (allowed.length === 0) return { ok: false, code: "INVALID_VALUE" };
    }

    if (value === null) {
      await tx.ticketValue.delete({ where: key });
    } else {
      const { workspaceId, boardId } = ticket;
      const cleared = { textValue: null, numberValue: null, dateValue: null, endDate: null, personId: null };
      const next = { ...cleared, ...data(column.type, value) };
      await tx.ticketValue.upsert({
        where: key,
        create: { ticketId, columnId, workspaceId, boardId, ...next },
        update: next,
      });
    }
    await tx.ticket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
    await recordAudit(tx, actor, {
      action: "ticket.updated",
      entityType: "ticket",
      entityId: ticketId,
      workspaceId: ticket.workspaceId,
      before: { [column.name]: before },
      after: { [column.name]: value },
      metadata: { boardId: ticket.boardId, number: ticket.number, columnId },
    });
    return done;
  });
}
