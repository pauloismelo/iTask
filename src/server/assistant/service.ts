// No "server-only" here: tests import this module.
import { type Actor, withActor } from "../db";
import { helpSections, type Role } from "../help/articles";
import { recordQuestion } from "./log";
import { askModels, type Message } from "./openrouter";
import { messagesFor, parseReply } from "./prompt";

export const LIMITS = { perPerson: 10, everyone: 200 };

/** Counts a question against today's limits (UTC). The database does it, so two at once cannot both pass. */
export async function takeQuestion(actor: Actor, { perPerson, everyone } = LIMITS) {
  const [row] = await withActor(
    actor,
    (tx) =>
      tx.$queryRaw<{ result: "OK" | "PERSON" | "TOTAL" }[]>`
        SELECT app.take_assistant_question(${perPerson}::int, ${everyone}::int) AS result`,
  );
  return row.result;
}

export type Question = { question: string; history: Exclude<Message, { role: "system" }>[] };

export async function answerQuestion(
  env: { key: string; models: string[] },
  actor: Actor & { role: Role },
  { question, history }: Question,
) {
  const taken = await takeQuestion(actor);
  if (taken !== "OK") return { ok: false as const, code: `LIMIT_${taken}` as const };

  // Outside any transaction: a model can take a long time.
  const said = await askModels(env, messagesFor(actor.role, question, history));
  const reply = said && parseReply(said.text, helpSections(actor.role));
  if (!said || !reply?.answer) return { ok: false as const, code: "UNAVAILABLE" as const };
  // Without its entry the answer still counts; it only cannot be marked.
  const id = await recordQuestion(actor, question, reply, said.model).catch((error: unknown) => {
    console.error("Could not record an assistant question", error instanceof Error ? error.name : "unknown");
    return undefined;
  });
  return { ok: true as const, data: { ...reply, id } };
}
