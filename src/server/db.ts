// Copy to src/server/db.ts.
// Two clients on purpose: each uses a database role that can do only its own job.
import { PrismaPg } from "@prisma/adapter-pg";
import { type Prisma, PrismaClient } from "@/generated/prisma/client";
import type { AuditAction } from "./audit-actions";
import { AccessDeniedError, type DeniedTarget } from "./errors";

// Stands in when a URL is missing, so pages can still be imported and built. Using it says what is missing.
function missingClient(name: string): PrismaClient {
  return new Proxy({} as PrismaClient, {
    get(_, property) {
      // Better Auth looks for the data model as soon as it loads, and accepts not finding it.
      if (property === "_runtimeDataModel") return undefined;
      throw new Error(`${name} is not set`);
    },
  });
}

function createClient(url: string | undefined, name: string) {
  if (!url) return missingClient(name);
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url, max: 5, connectionTimeoutMillis: 5_000 }),
  });
}

const globalForDb = globalThis as unknown as {
  appDb?: PrismaClient;
  authDb?: PrismaClient;
};

/** Never import appDb outside src/server. Use withActor(). */
const appDb = (globalForDb.appDb ??= createClient(process.env.DATABASE_URL, "DATABASE_URL"));
/** Better Auth and invitation acceptance only. */
export const authDb = (globalForDb.authDb ??= createClient(process.env.AUTH_DATABASE_URL, "AUTH_DATABASE_URL"));

export type Tx = Prisma.TransactionClient;
export type RequestMeta = { ip?: string; userAgent?: string; requestId?: string };
export type Actor = { id: string; meta: RequestMeta };

/**
 * The only way to query as a signed-in person. Row-level security reads
 * app.user_id, which lasts exactly as long as this transaction. Without it,
 * queries return nothing.
 *
 * An AccessDeniedError thrown by `work` rolls everything back and is then
 * recorded in a transaction of its own.
 */
export async function withActor<T>(actor: Actor, work: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await actorTransaction(actor, work);
  } catch (error) {
    if (error instanceof AccessDeniedError) await recordDenial(actor, error.target);
    throw error;
  }
}

function actorTransaction<T>(actor: Actor, work: (tx: Tx) => Promise<T>): Promise<T> {
  return appDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${actor.id}, true)`;
    return work(tx);
  });
}

// Nothing changed, so a failure here is logged and the person is still refused.
async function recordDenial(actor: Actor, { code, ...target }: DeniedTarget) {
  const reason = code === "FORBIDDEN" ? "forbidden" : "not_found_or_forbidden";
  try {
    await actorTransaction(actor, (tx) =>
      recordAudit(tx, actor, { action: "access.denied", ...target, metadata: { reason } }),
    );
  } catch (error) {
    console.error("Could not record access.denied", error);
  }
}

/**
 * Scheduled maintenance, called only by the protected cron route. No person is
 * involved, so row-level security shows it nothing; it can only run these two
 * database functions.
 */
export async function runMaintenance() {
  await appDb.$executeRaw`SELECT app.ensure_partitions()`;
  const [row] = await appDb.$queryRaw<{ removed: bigint }[]>`
    SELECT app.purge_expired_activity() AS removed`;
  const purgedViews = Number(row.removed);
  await authDb.auditEvent.createMany({
    data: [
      {
        actorType: "SYSTEM",
        action: "system.maintenance_ran",
        entityType: "system",
        metadata: { purgedViews },
      },
    ],
  });
  return { purgedViews };
}

export type AuditInput = {
  action: AuditAction;
  entityType: string;
  entityId?: string;
  workspaceId?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  metadata?: Prisma.InputJsonValue;
};

/**
 * Call inside withActor(), next to the change it describes. If it throws, the
 * change rolls back. Uses createMany because create() reads the row back, and
 * only Administrators may read audit entries.
 */
export async function recordAudit(tx: Tx, actor: Actor, input: AuditInput) {
  await tx.auditEvent.createMany({
    data: [{ actorType: "USER", actorId: actor.id, ...actor.meta, ...input }],
  });
}
