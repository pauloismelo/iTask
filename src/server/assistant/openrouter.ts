// No "server-only" here: tests import this module.
export type Message = { role: "system" | "user" | "assistant"; content: string };

const URL = "https://openrouter.ai/api/v1/chat/completions";
/** Free models are slow. The route's maxDuration covers one of each. */
const timeLimit = (model: string) => (model.endsWith(":free") ? 90_000 : 20_000);

/** The first model that answers. Undefined when none does. */
export async function askModels(
  env: { key: string; models: string[] },
  messages: Message[],
  send: typeof fetch = fetch,
) {
  for (const model of env.models) {
    try {
      const response = await send(URL, {
        method: "POST",
        signal: AbortSignal.timeout(timeLimit(model)),
        headers: { Authorization: `Bearer ${env.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          // Only providers that do not keep the data to train on it.
          provider: { data_collection: "deny" },
          temperature: 0.2,
          // Some models think within this allowance before they write.
          max_tokens: 3000,
          messages,
        }),
      });
      const choice = response.ok ? (await response.json()).choices?.[0] : undefined;
      const text = choice?.error ? undefined : choice?.message?.content;
      if (typeof text === "string" && text.trim()) return { model, text };
      console.error(`The assistant got no answer from ${model} (status ${response.status})`);
    } catch (error) {
      console.error(`The assistant could not reach ${model} (${error instanceof Error ? error.name : "unknown"})`);
    }
  }
}
