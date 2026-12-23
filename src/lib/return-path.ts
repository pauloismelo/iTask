const ORIGIN = "http://internal.invalid";

/** Where to go after sign-in. Anything that could leave this site becomes the home page. */
export function safeReturnPath(value: unknown): string {
  // Browsers treat "\" as "/" and ignore tabs and line breaks, so none of them may appear.
  if (typeof value !== "string" || !value.startsWith("/") || /[\\\u0000-\u001f]/.test(value)) return "/";

  const url = new URL(value, ORIGIN);
  const path = `${url.pathname}${url.search}${url.hash}`;
  // "/..//host" normalizes to "//host", which a browser reads as another site.
  return url.origin === ORIGIN && !path.startsWith("//") ? path : "/";
}
