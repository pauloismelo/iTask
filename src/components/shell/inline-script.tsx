"use client";

/**
 * A script that runs while the HTML is read, before anything is painted. The other type on the client
 * keeps React from warning about a script it would never run. See the Next.js guide
 * "preventing-flash-before-hydration".
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
