import { describe, expect, it } from "vitest";
import { type Email, sendInvitationEmail, sendPasswordResetEmail } from "@/server/email";
import messages from "../../messages/en.json";

describe("sendPasswordResetEmail", () => {
  it("sends the link to the person, with the text from messages/en.json", async () => {
    const sent: Email[] = [];
    const url = "http://localhost:3000/api/auth/reset-password/abc?callbackURL=%2Freset-password";

    await sendPasswordResetEmail("person@example.com", url, { send: async (email) => void sent.push(email) });

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("person@example.com");
    expect(sent[0].subject).toBe(messages.Email.passwordReset.subject);
    expect(sent[0].text).toContain(url);
  });
});

describe("sendInvitationEmail", () => {
  it("sends the link to the invited person, with the text from messages/en.json", async () => {
    const sent: Email[] = [];
    const url = "http://localhost:3000/invite/abc";

    await sendInvitationEmail("new@example.com", url, { send: async (email) => void sent.push(email) });

    expect(sent).toMatchObject([{ to: "new@example.com", subject: messages.Email.invitation.subject }]);
    expect(sent[0].text).toContain(url);
  });
});
