"use client";

import {
  Building2,
  CircleHelp,
  CircleUser,
  House,
  MailPlus,
  Menu,
  MessagesSquare,
  SquareKanban,
  Users,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Assistant } from "@/components/help/assistant";
import { Bell } from "@/components/notifications/bell";
import { Button } from "@/components/ui/button";
import { watchUnread } from "@/lib/unread-watch";
import { NavLink } from "./nav-link";
import { ThemeToggle } from "./theme-toggle";

type Props = {
  companies: { id: string; name: string; archived: boolean }[];
  isAdmin: boolean;
  unread: number;
  /** Whether the help assistant is configured. */
  assistant: boolean;
  children: ReactNode;
};

/** Sidebar on wide screens; on a phone, a menu that opens above the page. */
export function AppShell({ companies, isAdmin, unread: drawn, assistant, children }: Props) {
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

  const icon = "size-4 shrink-0";
  const heading = "px-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase";

  return (
    <div className="flex flex-1 flex-col" onKeyDown={(event) => closeOnEscape(event.key)}>
      <a href="#content" className="sr-only focus:not-sr-only focus:p-2">
        {t("skip")}
      </a>
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3">
        <Button
          ref={toggle}
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label={open ? t("close") : t("menu")}
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpen(!open)}
        >
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </Button>
        <SquareKanban aria-hidden className="size-6 shrink-0 text-primary" />
        <span className="text-lg font-bold tracking-tight">{app("name")}</span>
        <span className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Bell unread={unread} />
        </span>
      </header>
      <div className="flex min-w-0 flex-1 flex-col md:flex-row">
        <nav
          id="sidebar"
          aria-label={t("navigation")}
          className={`${open ? "flex" : "hidden"} flex-col gap-5 border-b bg-sidebar p-3 md:sticky md:top-14 md:flex md:h-[calc(100dvh-3.5rem)] md:w-60 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0`}
        >
          <div className="flex flex-col">
            <NavLink href="/" onClick={close} icon={<House aria-hidden className={icon} />}>
              {t("home")}
            </NavLink>
          </div>
          <div className="flex flex-col gap-0.5">
            <p className={heading}>{t("yourCompanies")}</p>
            {companies.length === 0 && <p className="px-2 text-sm text-muted-foreground">{t("noCompanies")}</p>}
            {companies.map((company) => (
              <NavLink
                key={company.id}
                href={`/w/${company.id}`}
                onClick={close}
                icon={
                  <span
                    aria-hidden
                    className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground"
                  >
                    {company.name.charAt(0).toUpperCase()}
                  </span>
                }
              >
                {company.name}
                {company.archived && <span className="text-muted-foreground"> ({t("archived")})</span>}
              </NavLink>
            ))}
          </div>
          {isAdmin && (
            <div className="flex flex-col gap-0.5">
              <p className={heading}>{t("administration")}</p>
              <NavLink href="/admin/companies" onClick={close} icon={<Building2 aria-hidden className={icon} />}>
                {app("companies")}
              </NavLink>
              <NavLink href="/admin/people" onClick={close} icon={<Users aria-hidden className={icon} />}>
                {app("people")}
              </NavLink>
              <NavLink href="/admin/invitations" onClick={close} icon={<MailPlus aria-hidden className={icon} />}>
                {app("invitations")}
              </NavLink>
              {assistant && (
                <NavLink href="/admin/assistant" onClick={close} icon={<MessagesSquare aria-hidden className={icon} />}>
                  {app("assistantQuestions")}
                </NavLink>
              )}
            </div>
          )}
          <div className="flex flex-col gap-1 border-t pt-3 md:mt-auto">
            <NavLink href="/account" onClick={close} icon={<CircleUser aria-hidden className={icon} />}>
              {app("account")}
            </NavLink>
            <NavLink href="/help" onClick={close} icon={<CircleHelp aria-hidden className={icon} />}>
              {app("help")}
            </NavLink>
            <SignOutButton />
          </div>
        </nav>
        <main
          id="content"
          tabIndex={-1}
          // Room to scroll the page's last line from under the assistant's button.
          className={`flex min-w-0 flex-1 flex-col gap-4 p-4 md:p-6 ${assistant ? "pb-20 md:pb-20" : ""}`}
        >
          {children}
        </main>
      </div>
      {assistant && <Assistant />}
    </div>
  );
}
