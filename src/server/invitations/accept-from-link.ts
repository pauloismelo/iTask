// No "server-only" here: tests import this module.
import { headers } from "next/headers";
import { z } from "zod";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/password";
import { PRIVACY_NOTICE_VERSION } from "@/lib/privacy";
import { requestMeta } from "../actor";
import { auth } from "../auth";
import { acceptInvitation, InvitationError } from "./accept-invitation";

const schema = z.object({
  token: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
});

export type AcceptResult =
  { ok: true; data: { signedIn: boolean } } | { ok: false; code: "INVALID_INPUT" | "INVALID_INVITATION" };

// An account for this email appeared in the meantime: the link is of no use, and says no more than that.
const isDuplicate = (error: unknown) => error instanceof Error && "code" in error && error.code === "P2002";

export async function acceptFromLink(input: unknown): Promise<AcceptResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };

  const requestHeaders = await headers();
  let email: string;
  try {
    const accepted = await acceptInvitation(
      { ...parsed.data, privacyNoticeVersion: PRIVACY_NOTICE_VERSION },
      requestMeta(requestHeaders),
    );
    email = accepted.email;
  } catch (error) {
    if (error instanceof InvitationError || isDuplicate(error)) return { ok: false, code: "INVALID_INVITATION" };
    throw error;
  }

  try {
    await auth.api.signInEmail({ body: { email, password: parsed.data.password }, headers: requestHeaders });
    return { ok: true, data: { signedIn: true } };
  } catch {
    // The account exists now, so send them to sign-in rather than report a failure.
    return { ok: true, data: { signedIn: false } };
  }
}
