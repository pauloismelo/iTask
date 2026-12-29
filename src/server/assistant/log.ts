// No "server-only" here: tests import this module.
// The questions asked, kept without who asked, so an Administrator can see what the guide lacks.
import { type Actor, withActor } from "../db";
import { assertAdmin } from "../permissions";
import type { Reply } from "./prompt";

export const SHOWN = ["all", "not-useful", "unanswered"] as const;
export type Shown = (typeof SHOWN)[number];

const MOST = 200;

/** The entry's id, which lets who asked mark it. The role is the database's. */
export async function recordQuestion(actor: Actor, question: string, reply: Reply, model: string) {
  const sources = reply.sources.map((source) => source.slug);
  const [row] = await withActor(
    actor,
    (tx) =>
      tx.$queryRaw<{ id: string }[]>`
        SELECT app.record_assistant_question(
          ${question}, ${reply.answer}, ${sources}::text[], ${model}, ${reply.answered}) AS id`,
  );
  return row.id;
}

export async function markQuestion(actor: Actor, id: string, useful: boolean) {
  await withActor(actor, (tx) => tx.$executeRaw`SELECT app.mark_assistant_question(${id}, ${useful})`);
}

/** The newest first. Within a day the order says nothing. */
export async function listQuestions(actor: Actor, shown: Shown) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "assistant_question");
    const oldest = new Date();
    oldest.setUTCHours(0, 0, 0, 0);
    oldest.setUTCDate(oldest.getUTCDate() - 90);
    return tx.assistantQuestion.findMany({
      where: {
        day: { gte: oldest },
        ...(shown === "not-useful" && { useful: false }),
        ...(shown === "unanswered" && { answered: false }),
      },
      orderBy: [{ day: "desc" }, { id: "asc" }],
      take: MOST,
    });
  });
}
