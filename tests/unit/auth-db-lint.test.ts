import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function restricted(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((message) => message.ruleId === "no-restricted-imports").length;
}

describe("importing authDb", () => {
  it.each([
    ["src/server/actor.ts", 'import { authDb } from "./db";'],
    ["src/server/people/service.ts", 'import { authDb } from "../db";'],
    ["src/app/page.tsx", 'import { authDb } from "@/server/db";'],
    ["src/server/people/service.ts", 'import * as db from "../db";'],
    ["src/server/people/service.ts", 'export { authDb } from "@/server/db";'],
    ["prisma/seed.ts", 'import { authDb } from "../src/server/db";'],
  ])("is blocked in %s: %s", async (filePath, code) => {
    expect(await restricted(filePath, code)).toBe(1);
  });

  it.each(["src/server/auth.ts", "src/server/invitations/accept-invitation.ts"])("is allowed in %s", async (file) => {
    expect(await restricted(file, 'import { authDb } from "@/server/db";')).toBe(0);
  });

  it("leaves the other exports of db.ts free to use", async () => {
    expect(await restricted("src/server/actor.ts", 'import { withActor } from "./db";')).toBe(0);
  });
});
