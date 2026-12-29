// Copy to src/server/db.ts.
// Two clients on purpose: each uses a database role that can do only its own job.
import { PrismaPg } from "@prisma/adapter-pg";
import { type Prisma, PrismaClient } from "@/generated/prisma/client";
import type { AuditAction } from "./audit-actions";
import { AccessDeniedError, type DeniedTarget } from "./errors";
import { storage } from "./storage";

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
export async function withActor<T>(actor: Actor, work: (tx: Tx) => Promise<T>, options?: Options): Promise<T> {
  try {
    return await actorTransaction(actor, work, options);
  } catch (error) {
    if (error instanceof AccessDeniedError) await recordDenial(actor, error.target);
    throw error;
  }
}

/**
 * For reading what a screen shows: all of it as of one instant. A record and what it points to are
 * asked for one after the other, and without this a removal between the two leaves a hole. Not for
 * writing, where it would turn a wait for someone else into a failure.
 */
export const SNAPSHOT = { isolationLevel: "RepeatableRead" } as const;
type Options = typeof SNAPSHOT;

function actorTransaction<T>(actor: Actor, work: (tx: Tx) => Promise<T>, options?: Options): Promise<T> {
  return appDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${actor.id}, true)`;
    return work(tx);
  }, options);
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

/** Removes the bytes and then the record of uploads nobody attached. A failure is tried again tomorrow. */
async function removeExpiredUploads() {
  const expired = await appDb.$queryRaw<{ id: string; storage_key: string }[]>`SELECT * FROM app.expired_uploads()`;
  const gone: string[] = [];
  for (let at = 0; at < expired.length; at += 10) {
    await Promise.all(
      expired.slice(at, at + 10).map(async ({ id, storage_key }) => {
        try {
          // Wherever it got to: as it arrived, or moved to be checked.
          await storage.remove(`uploads/${storage_key}`);
          await storage.remove(`files/${storage_key}`);
          gone.push(id);
        } catch (error) {
          console.error("Could not remove an expired upload", error);
        }
      }),
    );
  }
  const [row] = await appDb.$queryRaw<{ removed: bigint }[]>`SELECT app.purge_uploads(${gone}::text[]) AS removed`;
  return { removedUploads: Number(row.removed), failedUploads: expired.length - gone.length };
}

/**
 * Scheduled maintenance, called only by the protected cron route. No person is
 * involved, so row-level security shows it nothing; it can only run a few
 * database functions.
 */
export async function runMaintenance() {
  await appDb.$executeRaw`SELECT app.ensure_partitions()`;
  const [row] = await appDb.$queryRaw<{ removed: bigint }[]>`
    SELECT app.purge_expired_activity() AS removed`;
  const done = { purgedViews: Number(row.removed), ...(await removeExpiredUploads()) };
  await authDb.auditEvent.createMany({
    data: [
      {
        actorType: "SYSTEM",
        action: "system.maintenance_ran",
        entityType: "system",
        metadata: done,
      },
    ],
  });
  return done;
}

/** What one person is to be emailed about one ticket. For the scheduled check, which has no person. */
export async function claimEmails(most: number) {
  const rows = await appDb.$queryRaw<{ user_id: string; email: string; ids: bigint[] }[]>`
    SELECT user_id, email, ids FROM app.claim_notification_emails(${most}::int)`;
  return rows.map((row) => ({ userId: row.user_id, email: row.email, ids: row.ids }));
}

/** Sent, or nothing to send; otherwise it is left to be tried again. */
export async function finishEmail(ids: bigint[], done: boolean) {
  await appDb.$executeRaw`SELECT app.finish_notification_email(${ids}::bigint[], ${done})`;
}

/** Every SLA clock that is counting now. For the scheduled check. */
export async function runningClocks() {
  const rows = await appDb.$queryRaw<
    {
      ticket_id: string;
      clock: string;
      created_at: Date;
      rule: unknown;
      pauses: unknown;
      risk_warned: boolean;
      breach_warned: boolean;
      alerts_since: Date | null;
    }[]
  >`SELECT * FROM app.running_clocks()`;
  return rows.map((row) => ({
    ticketId: row.ticket_id,
    clock: row.clock,
    createdAt: row.created_at.getTime(),
    rule: row.rule,
    pauses: row.pauses,
    riskWarned: row.risk_warned,
    breachWarned: row.breach_warned,
    alertsSince: row.alerts_since?.getTime(),
  }));
}

/** Marks a clock as warned without warning anyone. */
export async function silenceSlaAlert(ticketId: string, clock: string, breach: boolean) {
  await appDb.$executeRaw`SELECT app.sla_silence(${ticketId}, ${clock}, ${breach})`;
}

/** Warns the staff about one clock, unless that was already done. */
export async function raiseSlaAlert(ticketId: string, clock: string, breach: boolean) {
  const [row] = await appDb.$queryRaw<{ raised: boolean }[]>`
    SELECT app.sla_alert(${ticketId}, ${clock}, ${breach}) AS raised`;
  return row.raised;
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
