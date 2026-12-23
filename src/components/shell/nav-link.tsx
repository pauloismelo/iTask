"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, children, onClick }: { href: string; children: ReactNode; onClick?: () => void }) {
  const current = usePathname() === href;

  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={current ? "page" : undefined}
      className="rounded-md px-2 py-1.5 text-sm break-words hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-medium"
    >
      {children}
    </Link>
  );
}
