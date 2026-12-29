"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({
  href,
  icon,
  children,
  onClick,
}: {
  href: string;
  /** Decoration only: the text names the link. */
  icon?: ReactNode;
  children: ReactNode;
  onClick?: () => void;
}) {
  const path = usePathname();
  const current = path === href;
  // A company stays lit while one of its boards is open, and Help while one of its articles is.
  const within = !current && (href.startsWith("/w/") || href === "/help") && path.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={current ? "page" : undefined}
      data-within={within || undefined}
      className="flex min-h-9 items-center gap-2.5 rounded-md px-2 py-1.5 text-sm break-words transition-colors hover:bg-foreground/5 aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent-foreground data-within:bg-foreground/5 data-within:font-semibold pointer-coarse:min-h-11"
    >
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
    </Link>
  );
}
