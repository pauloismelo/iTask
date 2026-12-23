import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUDIT_ACTIONS } from "@/server/audit-actions";

describe("AUDIT_ACTIONS", () => {
  it("matches the catalog in docs/05-audit-log.md", () => {
    const section = readFileSync("docs/05-audit-log.md", "utf8").split("## Stage 1 actions")[1].split("\n## ")[0];
    // Action names are the backticked words in the first column of the table.
    const documented = section
      .split("\n")
      .filter((line) => line.startsWith("| `"))
      .flatMap((line) => [...line.split("|")[1].matchAll(/`([^`]+)`/g)].map((match) => match[1]));

    expect([...AUDIT_ACTIONS].sort()).toEqual(documented.sort());
  });
});
