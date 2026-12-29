import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const workflow = read(".github/workflows/ci.yml");

// The text of one job, from its name to the next job.
function job(name: string) {
  const [, rest = ""] = workflow.split(`\n  ${name}:\n`);
  return rest.split(/\n {2}(?=\S)/)[0];
}

describe("production deployment", () => {
  it("is not started by Vercel, so nothing goes live before the tests and migrations", () => {
    expect(JSON.parse(read("vercel.json")).git).toEqual({ deploymentEnabled: false });
  });

  it("runs on each push to main, after the tests", () => {
    const deploy = job("deploy-production");
    expect(workflow).toContain("push:\n    branches: [main]");
    expect(deploy).toContain("needs: test");
    expect(deploy).toContain("if: github.event_name == 'push'\n");
    expect(deploy).toContain("environment: production");
  });

  it("runs the end-to-end journeys before anything is deployed", () => {
    expect(job("test")).toContain("run: pnpm test:e2e");
    // The runner already has Chrome. Downloading another browser took six minutes.
    expect(job("test")).not.toContain("playwright install");
  });

  it("migrates the database before building and deploying", () => {
    const deploy = job("deploy-production");
    const migrate = deploy.indexOf("prisma migrate deploy");
    expect(migrate).toBeGreaterThan(-1);
    expect(deploy.indexOf("vercel build --prod")).toBeGreaterThan(migrate);
    expect(deploy.indexOf("vercel deploy --prebuilt --prod")).toBeGreaterThan(migrate);
  });

  it("has no preview or temporary migration job left", () => {
    expect(workflow).not.toMatch(/migrate-preview|migrate-production|MIGRATE_ENABLED|DEPLOY_ENABLED/);
  });
});

describe("the scheduled check", () => {
  const schedule = read(".github/workflows/notify.yml");

  it("asks the live app every 5 minutes, with the secret from GitHub", () => {
    expect(schedule).toContain('cron: "*/5 * * * *"');
    expect(schedule).toContain("https://itask-omega.vercel.app/api/cron/notify");
    expect(schedule).toContain("CRON_SECRET: ${{ secrets.CRON_SECRET }}");
    expect(schedule).toMatch(/environment:\s+name: production\s+deployment: false/);
  });

  it("prints nothing of the answer or the secret in a public log", () => {
    expect(schedule).toContain("--output /dev/null");
    expect(schedule).not.toMatch(/echo.*\$CRON_SECRET|--verbose|set -x/);
  });
});
