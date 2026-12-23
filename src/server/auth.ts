// Copy to src/server/auth.ts.
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import type { AuditAction } from "./audit-actions";
import { authDb } from "./db";
import { sendPasswordResetEmail } from "./email";

type AuthAudit = {
  action: AuditAction;
  userId?: string;
  metadata?: { email: string };
  headers?: Headers;
};

async function auditAuth({ action, userId, metadata, headers }: AuthAudit) {
  await authDb.auditEvent.createMany({
    data: [
      {
        action,
        actorType: userId ? "USER" : "ANONYMOUS",
        actorId: userId,
        entityType: "user",
        entityId: userId,
        metadata,
        ip: headers?.get("x-forwarded-for")?.split(",")[0]?.trim(),
        userAgent: headers?.get("user-agent"),
      },
    ],
  });
}

// The promise is already running and its errors are caught. after() keeps the server alive until it ends.
function sendAfterResponse(task: Promise<unknown>) {
  try {
    after(task);
  } catch {
    // Outside a request there is nothing to keep alive.
  }
}

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(authDb, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true, // accounts are created only by acceptInvitation()
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => sendPasswordResetEmail(user.email, url),
    onPasswordReset: async ({ user }, request) =>
      auditAuth({ action: "auth.password_reset", userId: user.id, headers: request?.headers }),
  },
  user: {
    additionalFields: {
      role: { type: "string", input: false },
      deactivatedAt: { type: "date", required: false, input: false },
    },
  },
  // People are edited by Administrators, through the audited services.
  disabledPaths: ["/update-user", "/change-email", "/delete-user"],
  // In-memory limits do not work across serverless instances.
  rateLimit: { enabled: true, storage: "database" },
  advanced: {
    database: { generateId: "uuid" },
    // Better Auth skips this check under tests unless told. It refuses redirects to other sites.
    disableOriginCheck: false,
    // Reset emails go out after the answer: waiting, or failing, would show that the account exists.
    backgroundTasks: { handler: sendAfterResponse },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await authDb.user.findUnique({ where: { id: session.userId } });
          if (!user || user.deactivatedAt) {
            // Exactly the answer for a wrong password, or it would confirm that this one was right.
            throw new APIError("UNAUTHORIZED", {
              code: "INVALID_EMAIL_OR_PASSWORD",
              message: "Invalid email or password",
            });
          }
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-out") return;
      const token = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
      const session = token && (await authDb.session.findUnique({ where: { token } }));
      if (session) {
        await auditAuth({ action: "auth.signed_out", userId: session.userId, headers: ctx.headers });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email") {
        const userId = ctx.context.newSession?.user.id;
        await auditAuth({
          action: userId ? "auth.signed_in" : "auth.sign_in_failed",
          userId,
          metadata: {
            email: String(ctx.body?.email ?? "")
              .toLowerCase()
              .slice(0, 254),
          },
          headers: ctx.headers,
        });
      }
      if (ctx.path === "/change-password" && !(ctx.context.returned instanceof Error)) {
        const userId = ctx.context.session?.user.id;
        await auditAuth({ action: "auth.password_changed", userId, headers: ctx.headers });
      }
    }),
  },
  plugins: [nextCookies()], // must stay last
});
