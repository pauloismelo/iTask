// Runs in the browser, over the articles the person's role was given.
export type HelpEntry = { slug: string; title: string; keywords: string[]; text: string };

const SNIPPET = 160;

// The same length as what goes in, so a position found here is the position there.
const fold = (text: string) => text.replace(/[^]/g, (unit) => unit.normalize("NFD")[0].toLowerCase()[0]);

/** Articles holding every word typed, those with more of them in the title first. */
export function searchHelp(entries: HelpEntry[], query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  return entries
    .flatMap((entry) => {
      const title = fold(entry.title);
      const keywords = fold(entry.keywords.join(" "));
      const text = fold(entry.text);
      if (!words.every((word) => `${title} ${keywords} ${text}`.includes(word))) return [];
      const score = words.reduce((sum, w) => sum + (title.includes(w) ? 4 : keywords.includes(w) ? 2 : 1), 0);
      const at = words.map((word) => text.indexOf(word)).find((index) => index >= 0) ?? 0;
      const from = Math.max(0, at - SNIPPET / 4);
      const cut = entry.text.slice(from, from + SNIPPET);
      const snippet = `${from > 0 ? "…" : ""}${cut}${from + SNIPPET < entry.text.length ? "…" : ""}`;
      return [{ slug: entry.slug, title: entry.title, snippet, score }];
    })
    .sort((a, b) => b.score - a.score);
}
