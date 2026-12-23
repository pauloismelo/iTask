// No "server-only" here: tests import this module.
import { type Actor, withActor } from "../db";
import { companyInPath } from "./path";

/** Views are not audit entries: a failure is logged and the entry is lost (docs/05). */
export async function recordView(actor: Actor, path: string) {
  try {
    await withActor(actor, async (tx) => {
      const asked = companyInPath(path);
      // Row-level security answers only for a company the person can access.
      const company = asked ? await tx.workspace.findUnique({ where: { id: asked }, select: { id: true } }) : null;
      await tx.activityEvent.createMany({
        data: [
          {
            actorId: actor.id,
            action: company ? "workspace.viewed" : "page.viewed",
            workspaceId: company?.id,
            path,
            ip: actor.meta.ip,
            userAgent: actor.meta.userAgent,
          },
        ],
      });
    });
  } catch (error) {
    console.error("Could not record a view", error);
  }
}
