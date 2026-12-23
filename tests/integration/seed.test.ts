import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import type { Tx } from "@/server/db";
import { hashToken } from "@/server/invitations/token";
import { inviteFirstAdmin } from "../../prisma/first-admin";

const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL }) });
const baseUrl = "http://localhost:3000";
const email = () => `first-${randomUUID().slice(0, 8)}@example.com`;
const rollback = new Error("rollback");

// The database is shared with other tests: deactivate their Administrators inside a transaction, then undo.
// The lock stops tests running at the same time from adding one until then. They can still read.
async function withoutAdministrators(work: (tx: Tx) => Promise<void>) {
  await expect(
    owner.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE "user" IN SHARE ROW EXCLUSIVE MODE`;
      await tx.user.updateMany({ where: { role: "ADMIN" }, data: { deactivatedAt: new Date() } });
      await work(tx);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
}

afterAll(() => owner.$disconnect());

describe("inviteFirstAdmin", () => {
  it("creates an Administrator invitation, records it as the system and returns the link", async () => {
    await withoutAdministrators(async (tx) => {
      const address = email();
      const link = await inviteFirstAdmin(tx, { email: address.toUpperCase(), baseUrl });
      const token = link.split("/invite/")[1];

      const invitation = await tx.invitation.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
      expect(invitation).toMatchObject({ email: address, role: "ADMIN", invitedById: null });
      expect(link).toBe(`${baseUrl}/invite/${token}`);
      const entries = await tx.auditEvent.findMany({ where: { entityId: invitation.id } });
      expect(entries).toMatchObject([{ actorType: "SYSTEM", actorId: null, action: "invitation.created" }]);
      expect(JSON.stringify(entries)).not.toContain(token);
    });
  });

  it("revokes the earlier link when run again", async () => {
    await withoutAdministrators(async (tx) => {
      const address = email();
      await inviteFirstAdmin(tx, { email: address, baseUrl });
      await inviteFirstAdmin(tx, { email: address, baseUrl });

      const invitations = await tx.invitation.findMany({ where: { email: address } });
      expect(invitations.filter((i) => !i.revokedAt)).toHaveLength(1);
      expect(invitations).toHaveLength(2);
    });
  });

  it("refuses when an active Administrator exists", async () => {
    await withoutAdministrators(async (tx) => {
      await tx.user.create({ data: { name: "a", email: email(), role: "ADMIN" } });

      await expect(inviteFirstAdmin(tx, { email: email(), baseUrl })).rejects.toThrow(/Administrator already exists/);
    });
  });

  it("refuses an address that is not an email", async () => {
    await withoutAdministrators(async (tx) => {
      await expect(inviteFirstAdmin(tx, { email: "nobody", baseUrl })).rejects.toThrow(/FIRST_ADMIN_EMAIL/);
    });
  });
});
