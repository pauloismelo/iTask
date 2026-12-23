// No "server-only" here: tests import this module.
import { createTransport } from "nodemailer";
import { createTranslator } from "next-intl";
import messages from "../../messages/en.json";
import { serverEnv } from "./env";
import { INVITATION_DAYS } from "./invitations/token";

export type Email = { to: string; subject: string; text: string };

export interface EmailSender {
  send(email: Email): Promise<void>;
}

// Any SMTP provider works: only SMTP_URL and EMAIL_FROM change.
export function smtpSender(): EmailSender {
  const { SMTP_URL, EMAIL_FROM } = serverEnv();
  // Short limits: an Administrator waits for invitation emails, and the server has a time limit.
  const transport = createTransport({ url: SMTP_URL, connectionTimeout: 10_000, socketTimeout: 15_000 });

  return {
    async send(email) {
      await transport.sendMail({ from: EMAIL_FROM, ...email });
    },
  };
}

// The link lets its holder set a new password, so it is never logged.
export async function sendPasswordResetEmail(to: string, url: string, sender: EmailSender = smtpSender()) {
  const t = createTranslator({ locale: "en", messages, namespace: "Email.passwordReset" });
  await sender.send({ to, subject: t("subject"), text: t("body", { url }) });
}

export async function sendInvitationEmail(to: string, url: string, sender: EmailSender = smtpSender()) {
  const t = createTranslator({ locale: "en", messages, namespace: "Email.invitation" });
  await sender.send({ to, subject: t("subject"), text: t("body", { url, days: INVITATION_DAYS }) });
}
