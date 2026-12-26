// No "server-only" here: tests import this module.
import { z } from "zod";
import { FILES_MAX } from "@/lib/file";
import { DESCRIPTION_MAX, PRIORITIES, TITLE_MAX } from "@/lib/ticket";
import { readSla } from "../sla/read";
import { liveColumns } from "../boards/columns";
import { archived, inOrder, missing } from "../boards/shared";
import { type Actor, recordAudit, type Tx, withActor, SNAPSHOT } from "../db";
import { attachFiles, type CheckFailure, checkUploads } from "../files/service";
import { assigneesOf, peopleOf } from "./people";
import { readSubitems } from "./subitems";
import { readValues } from "./values";
import { live } from "./work";

export type TicketFailure = "INVALID_INPUT" | "INVALID_GROUP" | "ARCHIVED" | CheckFailure;
type Result = { ok: true; data: { id: string; number: number } } | { ok: false; code: TicketFailure };

const schema = z.object({
  title: z.string().trim().min(1).max(TITLE_MAX),
  description: z.string().trim().max(DESCRIPTION_MAX).default(""),
  priority: z.enum(PRIORITIES).default("MEDIUM"),
  groupId: z.string().max(100).optional(),
  files: z.array(z.string().min(1).max(100)).max(FILES_MAX).default([]),
});

/** A board the person can see. Missing and forbidden look the same. */
async function visibleBoard(tx: Tx, boardId: string, workspaceId?: string) {
  const board = await tx.board.findUnique({
    where: { id: boardId, workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      workspaceId: true,
      workspace: { select: { archivedAt: true, timeZone: true } },
    },
  });
  if (!board) throw missing("board", boardId);
  return board;
}

// Asked of the database: a User cannot read a group that holds none of their tickets.
async function intake(tx: Tx, boardId: string) {
  const [row] = await tx.$queryRaw<{ groupId: string; statusId: string }[]>`
    SELECT app.intake_group(${boardId}) AS "groupId",
           app.first_status(${boardId}, 'NEW'::"StatusMeaning") AS "statusId"`;
  return row;
}

/** Anyone who can see the board may open a ticket. Only staff choose its group. */
export async function createTicket(actor: Actor, boardId: string, input: unknown): Promise<Result> {
  const parsed = schema.safeParse(input);
  // Storage is looked at before the transaction, which should not wait on it.
  const failed = parsed.success ? await checkUploads(actor, parsed.data.files) : null;
  if (failed) return failed;

  return withActor<Result>(actor, async (tx) => {
    const board = await visibleBoard(tx, boardId);
    if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
    if (board.workspace.archivedAt) return archived;

    const { title, description, priority } = parsed.data;
    const person = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
    const first = await intake(tx, boardId);
    let groupId = first.groupId;
    if (person.role !== "USER" && parsed.data.groupId) {
      groupId = parsed.data.groupId;
      if (!(await tx.boardGroup.count({ where: { id: groupId, boardId, deletedAt: null } }))) {
        return { ok: false, code: "INVALID_GROUP" };
      }
    }

    const { workspaceId } = board;
    const data = { title, description, priority, groupId, statusId: first.statusId };
    const { id, number } = await tx.ticket.create({
      data: { ...data, workspaceId, boardId, requesterId: actor.id },
      select: { id: true, number: true },
    });
    await recordAudit(tx, actor, {
      action: "ticket.created",
      entityType: "ticket",
      entityId: id,
      workspaceId,
      after: { number, ...data },
      metadata: { boardId },
    });
    await attachFiles(tx, actor, parsed.data.files, { ticketId: id });
    return { ok: true, data: { id, number } };
  });
}

// Names only: an email is not something a User may see.
const person = { select: { id: true, name: true } } as const;
const fields = {
  id: true,
  number: true,
  title: true,
  priority: true,
  groupId: true,
  statusId: true,
  createdAt: true,
  updatedAt: true,
  requester: person,
  assignee: person,
} as const;

/** The board's table. Row-level security decides which groups and tickets this person gets. */
export async function listTickets(actor: Actor, workspaceId: string, boardId: string) {
  return withActor(actor, async (tx) => {
    const board = await visibleBoard(tx, boardId, workspaceId);
    const groups = await tx.boardGroup.findMany({
      where: { boardId, deletedAt: null },
      orderBy: [...inOrder],
      select: { id: true, name: true, color: true },
    });
    const statuses = await tx.boardStatus.findMany({
      where: { boardId },
      orderBy: [...inOrder],
      select: { id: true, name: true, color: true, meaning: true },
    });
    // Administrators can read deleted tickets, for the trash. They do not belong on the board.
    const tickets = await tx.ticket.findMany({
      where: { boardId, parentId: null, deletedAt: null },
      orderBy: { number: "asc" },
      select: fields,
    });
    // Only an Administrator assigns, so only they need the list.
    const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
    const assignees = role === "ADMIN" ? await assigneesOf(tx, board.workspaceId) : [];
    // Those of a deleted ticket find no parent below, and so are left out.
    const subitems = await readSubitems(tx, { boardId });
    const columns = await liveColumns(tx, boardId);
    const values = await readValues(tx, { boardId });
    const sla = await readSla(tx, board.workspaceId, role, { boardId });
    // The choices of a Person column. A User changes nothing, so gets none.
    const picks = role !== "USER" && columns.some((column) => column.type === "PERSON");
    const people = picks ? await peopleOf(tx, board.workspaceId) : [];
    return {
      assignees,
      columns,
      people,
      hasSla: sla !== undefined,
      board: {
        id: board.id,
        name: board.name,
        archived: board.workspace.archivedAt !== null,
        timeZone: board.workspace.timeZone,
      },
      statuses,
      groups: groups.map((group) => ({
        ...group,
        tickets: tickets
          .filter((t) => t.groupId === group.id)
          .map((t) => ({
            ...t,
            values: values.get(t.id) ?? {},
            sla: sla?.get(t.id),
            subitems: subitems.filter((s) => s.parentId === t.id),
          })),
      })),
    };
  }, SNAPSHOT);
}

/** One ticket. Another person's, for a User, is the same as one that does not exist. */
export async function getTicket(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const ticket = await tx.ticket.findUnique({
      where: { id, ...live },
      select: { ...fields, description: true, boardId: true, workspaceId: true, parentId: true },
    });
    if (!ticket) throw missing("ticket", id);
    const values = await readValues(tx, { id });
    const subitems = await readSubitems(tx, { parentId: id });
    const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
    const sla = await readSla(tx, ticket.workspaceId, role, { id });
    return { ...ticket, values: values.get(id) ?? {}, sla: sla?.get(id), subitems };
  }, SNAPSHOT);
}
