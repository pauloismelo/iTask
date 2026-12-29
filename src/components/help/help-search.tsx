"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { type HelpEntry, searchHelp } from "@/lib/help-search";

/** The search field. While it holds something, its results take the place of the topics. */
export function HelpSearch({ entries, children }: { entries: HelpEntry[]; children: ReactNode }) {
  const t = useTranslations("Help");
  const query = useSearchParams().get("q") ?? "";
  const results = searchHelp(entries, query);
  const searching = query.trim() !== "";

  return (
    <>
      <span role="search" className="relative block w-full">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          value={query}
          maxLength={200}
          // Kept in the address, so Back from an article returns to the results.
          onChange={(event) => {
            const next = event.target.value;
            window.history.replaceState(null, "", next ? `?${new URLSearchParams({ q: next })}` : "/help");
          }}
          className="control h-10 w-full pl-9 pointer-coarse:h-11"
        />
      </span>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {searching && t("results", { count: results.length })}
      </p>
      {searching ? (
        <ul className="flex flex-col gap-2">
          {results.map((result) => (
            <li key={result.slug}>
              <Link href={`/help/${result.slug}`} className="surface flex flex-col gap-1 p-3 hover:border-ring">
                <span className="font-semibold">{result.title}</span>
                <span className="text-sm break-words text-muted-foreground">{result.snippet}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        children
      )}
    </>
  );
}
