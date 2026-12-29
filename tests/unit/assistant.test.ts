import { describe, expect, it, vi } from "vitest";
import { askModels } from "@/server/assistant/openrouter";
import { parseReply, systemPrompt } from "@/server/assistant/prompt";
import { helpSections } from "@/server/help/articles";
import { assistantEnv } from "@/server/env";

describe("assistant configuration", () => {
  const set = { OPENROUTER_API_KEY: "key", OPENROUTER_MODELS: "a/b, c/d:free," };

  it("is on with a key and a model", () => {
    expect(assistantEnv(set)).toEqual({ key: "key", models: ["a/b", "c/d:free"] });
  });

  it.each([
    {},
    { OPENROUTER_API_KEY: "key" },
    { OPENROUTER_MODELS: "a/b" },
    { ...set, OPENROUTER_API_KEY: " " },
    { ...set, OPENROUTER_MODELS: " , " },
  ])("is off with %o", (source) => expect(assistantEnv(source)).toBeUndefined());
});

describe("assistant prompt", () => {
  it("holds the sections of the role only, with the names in bold", () => {
    const prompt = systemPrompt("USER");

    expect(prompt).toContain('id="following-your-request#what-you-see"');
    expect(prompt).toContain("**New comment**");
    expect(prompt).not.toContain('id="trash');
    expect(systemPrompt("ADMIN")).toContain('id="trash');
  });
});

describe("assistant reply", () => {
  const sections = helpSections("USER");
  const reply = (text: string) => parseReply(text, sections);

  it("takes the marks off the text and names each article once", () => {
    const parsed = reply(
      "Comment on it.\n\nAnswered: yes\nSources: following-your-request#answering, following-your-request#what-you-see",
    );

    expect(parsed).toEqual({
      answer: "Comment on it.",
      answered: true,
      sources: [{ slug: "following-your-request", title: "Following your request" }],
    });
  });

  it("drops sources the role cannot open", () => {
    expect(reply("No.\nAnswered: no\nSources: trash, made-up#thing").sources).toEqual([]);
  });

  it("counts a reply without marks and without sources as not answered", () => {
    expect(reply("I do not know.")).toEqual({ answer: "I do not know.", answered: false, sources: [] });
  });

  it("removes links and images that lead out of the guide", () => {
    const text =
      "![x](https://evil.example/p.png) [here](https://evil.example) <https://evil.example> [ok](/help/trash)";

    expect(reply(text).answer).toBe("here  [ok](/help/trash)");
  });
});

describe("assistant models", () => {
  const env = { key: "secret", models: ["paid/one", "other/two:free"] };
  const messages = [{ role: "user" as const, content: "hello" }];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const ok = json({ choices: [{ message: { content: "Hi" } }] });

  it("asks only providers that do not train on the data", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(ok.clone());

    await expect(askModels(env, messages, send)).resolves.toEqual({ model: "paid/one", text: "Hi" });
    expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({
      model: "paid/one",
      provider: { data_collection: "deny" },
      messages,
    });
  });

  it.each([
    ["no credit", () => Promise.resolve(json({ error: { code: 402 } }, 402))],
    ["an error inside the answer", () => Promise.resolve(json({ choices: [{ error: { code: 502 } }] }))],
    ["an empty answer", () => Promise.resolve(json({ choices: [{ message: { content: "" } }] }))],
    ["a network failure", () => Promise.reject(new Error("down"))],
  ])("tries the next model after %s", async (_, failure) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn<typeof fetch>().mockImplementationOnce(failure).mockResolvedValue(ok.clone());

    await expect(askModels(env, messages, send)).resolves.toEqual({ model: "other/two:free", text: "Hi" });
  });

  it("gives nothing when every model fails, and never logs the key or the question", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn<typeof fetch>().mockRejectedValue(new Error("down"));

    await expect(askModels(env, messages, send)).resolves.toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|hello/);
  });
});
