"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/shell/link-pending";

/** A link from one panel to another, keeping the board's search and filters. */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  const query = useSearchParams().toString();
  return (
    <Link href={query ? `${href}?${query}` : href} scroll={false} className="underline underline-offset-4">
      {children}
      <LinkPending />
    </Link>
  );
}
