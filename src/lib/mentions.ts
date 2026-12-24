export type MentionPart = { text: string; mention?: true };

const WORD = "[\\p{L}\\p{N}]";
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "@Name" standing alone: not inside an address, and not the start of a longer name. */
const pattern = (names: string[]) =>
  new RegExp(`(?<!${WORD})@(?:${names.map(escaped).join("|")})(?!${WORD})`, "gu");

export const hasMention = (text: string, name: string) => pattern([name]).test(text);

export function splitMentions(text: string, names: string[]): MentionPart[] {
  if (names.length === 0) return [{ text }];
  // The longest first, so "@Ann Lee" is not read as "@Ann".
  const longest = [...names].sort((a, b) => b.length - a.length);
  const parts: MentionPart[] = [];
  let done = 0;
  for (const match of text.matchAll(pattern(longest))) {
    if (match.index > done) parts.push({ text: text.slice(done, match.index) });
    parts.push({ text: match[0], mention: true });
    done = match.index + match[0].length;
  }
  if (done < text.length) parts.push({ text: text.slice(done) });
  return parts;
}

/** What follows an "@" on the caret's line, if it may be the start of a name. */
export function mentionQuery(text: string, caret: number) {
  const before = text.slice(0, caret);
  const found = new RegExp(`(?<!${WORD})@([^@\\n]{0,40})$`, "u").exec(before);
  return found ? { start: found.index, query: found[1] } : undefined;
}
