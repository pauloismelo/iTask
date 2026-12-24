export type TextPart = { text: string; href?: string };

const ADDRESS = /https?:\/\/[^\s<>"]+/gi;

/** An address rarely ends in punctuation; a closing bracket is its own only if it opened one. */
function trimmed(address: string) {
  let end = address.length;
  for (; end > 0; end -= 1) {
    const last = address[end - 1];
    if (".,;:!?'".includes(last)) continue;
    const open = last === ")" ? "(" : last === "]" ? "[" : undefined;
    const kept = address.slice(0, end);
    if (open && kept.split(open).length < kept.split(last).length) continue;
    break;
  }
  return address.slice(0, end);
}

/** The text in pieces, the web addresses marked. Only http and https are ever linked. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let done = 0;
  for (const match of text.matchAll(ADDRESS)) {
    const address = trimmed(match[0]);
    if (address.endsWith("//")) continue;
    if (match.index > done) parts.push({ text: text.slice(done, match.index) });
    parts.push({ text: address, href: address });
    done = match.index + address.length;
  }
  if (done < text.length) parts.push({ text: text.slice(done) });
  return parts;
}
