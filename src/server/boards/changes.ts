// No "server-only" here: tests import this module.
import { type Actor, withActor } from "../db";
import { live } from "../tickets/work";

/**
 * A stamp of everything this person can see on a board: it moves when any of it does, and says
 * nothing else. Row-level security decides what goes into it, so what a person cannot see cannot
 * move it. Nothing is written, so asking is neither a view nor a refusal. Null: no such board.
 *
 * Built from each row's xmin, which Postgres changes on every write, so no table needs a version
 * of its own. A sum does not depend on the order the rows come in.
 */
export async function boardStamp(actor: Actor, boardId: string): Promise<string | null> {
  const [row] = await withActor(
    actor,
    (tx) => tx.$queryRaw<{ stamp: string }[]>`
      SELECT md5(concat_ws('|',
        b.xmin::text,
        w.xmin::text,
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(g.id, ':', g.xmin::text), 0)))
         FROM board_group g WHERE g.board_id = b.id AND g.deleted_at IS NULL),
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(s.id, ':', s.xmin::text), 0)))
         FROM board_status s WHERE s.board_id = b.id),
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(c.id, ':', c.xmin::text), 0)))
         FROM board_column c WHERE c.board_id = b.id AND c.deleted_at IS NULL),
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(t.id, ':', t.xmin::text), 0)))
         FROM ticket t WHERE t.board_id = b.id AND t.deleted_at IS NULL),
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(v.ticket_id, ':', v.column_id, ':', v.xmin::text), 0)))
         FROM ticket_value v WHERE v.board_id = b.id),
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(m.id, ':', m.xmin::text), 0)))
         FROM comment m JOIN ticket t ON t.id = m.ticket_id
         WHERE t.board_id = b.id AND t.deleted_at IS NULL AND m.deleted_at IS NULL),
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(n.comment_id, ':', n.user_id, ':', n.xmin::text), 0)))
         FROM comment_mention n JOIN comment m ON m.id = n.comment_id JOIN ticket t ON t.id = m.ticket_id
         WHERE t.board_id = b.id AND t.deleted_at IS NULL AND m.deleted_at IS NULL),
        (SELECT concat(count(*), ':', sum(hashtextextended(concat(f.id, ':', f.xmin::text), 0)))
         FROM file f WHERE f.board_id = b.id AND f.ready_at IS NOT NULL AND f.deleted_at IS NULL)
      )) AS stamp
      FROM board b JOIN workspace w ON w.id = b.workspace_id
      WHERE b.id = ${boardId} AND b.deleted_at IS NULL`,
  );
  return row?.stamp ?? null;
}

/** Whether an open panel still has its ticket. Asked like the stamp: nothing is written when it has not. */
export async function ticketIsOpen(actor: Actor, boardId: string, ticketId: string) {
  return withActor(actor, async (tx) => (await tx.ticket.count({ where: { id: ticketId, boardId, ...live } })) > 0);
}
