"use client";

import { useLinkStatus } from "next/link";
import { useTranslations } from "next-intl";

/**
 * Put inside a Link: it spins while the next page is on its way. A loading.js would stream the page
 * before the permission checks, and a refusal would answer 200. Its room is always kept.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  const t = useTranslations("App");

  return (
    <span
      role={pending ? "img" : undefined}
      aria-label={pending ? t("loading") : undefined}
      aria-hidden={!pending}
      className={`ml-1.5 inline-block size-3 rounded-full border-2 border-current border-t-transparent align-middle ${
        pending ? "animate-spin" : "opacity-0"
      }`}
    />
  );
}
