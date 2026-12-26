// No "server-only" here: tests import this module.
// The emails of notifications that stayed unread. Sending is bookkeeping and is not audited.
import { createTranslator } from "next-intl";
import messages from "../../../messages/en.json";
import { claimEmails, finishEmail } from "../db";
import { type EmailSender, smtpSender } from "../email";
import { serverEnv } from "../env";
import { readForEmail } from "./service";

// Within the time a function may run.
const BUDGET = 40_000;
const AT_ONCE = 20;

const text = createTranslator({ locale: "en", messages, namespace: "Email.notification" });
const what = createTranslator({ locale: "en", messages, namespace: "Notifications" });

export async function sendNotificationEmails(sender: EmailSender = smtpSender()) {
  const started = Date.now();
  const base = serverEnv().BETTER_AUTH_URL.replace(/\/$/, "");
  const done = { sent: 0, failed: 0 };

  while (Date.now() - started < BUDGET) {
    const claimed = await claimEmails(AT_ONCE);
    for (const { userId, email, ids } of claimed) {
      try {
        // Read as the person reading it would: what they cannot see is not sent.
        const items = await readForEmail({ id: userId, meta: {} }, ids);
        if (items.length > 0) {
          const [{ company, number, title, href }] = items;
          const lines = items.map((item) =>
            what(item.kind, {
              actor: item.actor ?? what("someone"),
              status: item.status ?? "",
              clock: item.clock ?? "",
            }),
          );
          // SLA alerts cannot be turned off, so an email of those alone does not say how to stop them.
          const body = items.every((item) => item.clock) ? "alert" : "body";
          await sender.send({
            to: email,
            subject: text("subject", { company, number: String(number), title }),
            text: text(body, { lines: lines.join("\n"), url: `${base}${href}`, account: `${base}/account` }),
          });
          done.sent++;
        }
        await finishEmail(ids, true);
      } catch (error) {
        // Not the message: it may name the address.
        console.error("A notification email failed:", (error as { code?: string }).code ?? "unknown");
        done.failed++;
        await finishEmail(ids, false);
      }
    }
    // A full batch may mean that more are waiting.
    if (claimed.length < AT_ONCE) break;
  }
  return done;
}
