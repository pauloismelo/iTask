// No "server-only" here: tests import this module.
const TOKEN_PAGES = /^\/(invite|reset-password|api\/auth\/reset-password)\/.+/i;

/** The path as it may be stored: no query string, no fragment, no token. Null if it is not a path of this site. */
export function cleanPath(value: string): string | null {
  if (!value.startsWith("/") || value.length > 500) return null;

  let decoded: string;
  try {
    // Decoded first, so that an encoded letter cannot hide a token page.
    decoded = decodeURIComponent(value.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  if (/[\u0000-\u001f]/.test(decoded)) return null;

  const segments: string[] = [];
  for (const segment of decoded.split(/[/\\]+/)) {
    if (segment === "..") segments.pop();
    else if (segment && segment !== ".") segments.push(segment);
  }
  const path = `/${segments.join("/")}`;
  const tokenPage = path.match(TOKEN_PAGES);
  return tokenPage ? `/${tokenPage[1].toLowerCase()}/[token]` : path;
}

export const companyInPath = (path: string) => path.match(/^\/w\/([^/]+)/)?.[1];
