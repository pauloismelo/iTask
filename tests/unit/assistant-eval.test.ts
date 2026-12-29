// Asks a real model the questions of docs/chatbot/model-test.md, to be read and marked by hand.
// It spends quota and money, so it runs only when asked: ASSISTANT_EVAL=1 pnpm vitest run assistant-eval
import "dotenv/config";
import { readFileSync } from "node:fs";
import { it } from "vitest";
import { askModels } from "@/server/assistant/openrouter";
import { messagesFor, parseReply } from "@/server/assistant/prompt";
import { helpSections, type Role } from "@/server/help/articles";
import { assistantEnv } from "@/server/env";

const questions = [
  ...readFileSync("docs/chatbot/model-test.md", "utf8").matchAll(/^\| (USER|TECHNICAL|ADMIN) \| (.+) \|$/gm),
];

it.runIf(process.env.ASSISTANT_EVAL)(
  "answers the quality questions",
  async () => {
    const env = assistantEnv();
    if (!env) throw new Error("Set OPENROUTER_API_KEY and OPENROUTER_MODELS");
    for (const [at, [, role, question]] of questions.entries()) {
      const started = Date.now();
      const said = await askModels(env, messagesFor(role as Role, question));
      const reply = said && parseReply(said.text, helpSections(role as Role));
      process.stdout.write(
        `\n=== ${at + 1} ${role} | ${said?.model} | ${(Date.now() - started) / 1000}s\nQ: ${question}\n${reply?.answer}\n` +
          `answered: ${reply?.answered} | ${reply?.sources.map((source) => source.slug).join(", ")}\n`,
      );
    }
  },
  600_000,
);
