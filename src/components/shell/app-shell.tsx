"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Bell } from "@/components/notifications/bell";
import { Button } from "@/components/ui/button";
import { watchUnread } from "@/lib/unread-watch";
import { NavLink } from "./nav-link";

type Props = {
  companies: { id: string; name: string; archived: boolean }[];
  isAdmin: boolean;
  unread: number;
  children: ReactNode;
};

/** Sidebar on wide screens; on a phone, a menu that opens above the page. */
export function AppShell({ companies, isAdmin, unread: drawn, children }: Props) {
  // The number drawn with the page, until it is asked again or the page is drawn with another.
  const [count, setCount] = useState({ drawn, now: drawn });
  if (count.drawn !== drawn) setCount({ drawn, now: drawn });
  const unread = count.now;
  useEffect(() => watchUnread((now) => setCount((current) => ({ ...current, now }))), []);
  const t = useTranslations("Shell");
  const app = useTranslations("App");
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  function closeOnEscape(key: string) {
    if (key !== "Escape" || !open) return;
    close();
    toggle.current?.focus();
  }

  return (
    <div className="flex flex-1 flex-col md:flex-row" onKeyDown={(event) => closeOnEscape(event.key)}>
      <a href="#content" className="sr-only focus:not-sr-only focus:p-2">
        {t("skip")}
      </a>
      <div className="flex items-center justify-between border-b p-3 md:hidden">
        <span className="font-semibold">{app("name")}</span>
        <span className="ml-auto pr-2">
          <Bell unread={unread} />
        </span>
        <Button
          ref={toggle}
          variant="outline"
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpen(!open)}
        >
          {open ? t("close") : t("menu")}
        </Button>
      </div>
      <nav
        id="sidebar"
        aria-label={t("navigation")}
        className={`${open ? "flex" : "hidden"} flex-col gap-4 border-b p-3 md:flex md:w-60 md:shrink-0 md:border-r md:border-b-0`}
      >
        <div className="hidden items-center justify-between px-2 md:flex">
          <span className="font-semibold">{app("name")}</span>
          <Bell unread={unread} />
        </div>
        <div className="flex flex-col">
          <NavLink href="/" onClick={close}>
            {t("home")}
          </NavLink>
        </div>
        <div className="flex flex-col">
          <p className="px-2 pb-1 text-xs font-medium text-muted-foreground uppercase">{t("yourCompanies")}</p>
          {companies.length === 0 && <p className="px-2 text-sm text-muted-foreground">{t("noCompanies")}</p>}
          {companies.map((company) => (
            <NavLink key={company.id} href={`/w/${company.id}`} onClick={close}>
              {company.name}
              {company.archived && <span className="text-muted-foreground"> ({t("archived")})</span>}
            </NavLink>
          ))}
        </div>
        {isAdmin && (
          <div className="flex flex-col">
            <p className="px-2 pb-1 text-xs font-medium text-muted-foreground uppercase">{t("administration")}</p>
            <NavLink href="/admin/companies" onClick={close}>
              {app("companies")}
            </NavLink>
            <NavLink href="/admin/people" onClick={close}>
              {app("people")}
            </NavLink>
            <NavLink href="/admin/invitations" onClick={close}>
              {app("invitations")}
            </NavLink>
          </div>
        )}
        <div className="flex flex-col gap-2 md:mt-auto">
          <NavLink href="/account" onClick={close}>
            {app("account")}
          </NavLink>
          <SignOutButton />
        </div>
      </nav>
      <main id="content" tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-4 p-4">
        {children}
      </main>
    </div>
  );
}
