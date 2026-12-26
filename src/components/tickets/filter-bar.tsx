"use client";

import { Menu } from "@base-ui/react/menu";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { PRIORITIES } from "@/lib/ticket";
import {
  type Filters,
  isFiltering,
  ME,
  NO_FILTERS,
  VIEW_KEYS,
  readFilters,
  SLA_FILTERS,
  UNASSIGNED,
  writeFilters,
} from "@/lib/ticket-filter";

type Option = { id: string; name: string };

/** One filter: a menu that stays open while several values are ticked. */
function Pick({
  label,
  options,
  chosen,
  toggle,
}: {
  label: string;
  options: Option[];
  chosen: string[];
  toggle: (id: string, on: boolean) => void;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="outline" size="sm" />}>
        {label}
        {chosen.length > 0 && <span className="rounded bg-muted px-1.5">{chosen.length}</span>}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} align="start" className="z-10">
          <Menu.Popup className="max-h-72 min-w-44 overflow-y-auto rounded-lg border bg-background p-1 text-sm shadow-lg">
            {options.map((option) => (
              <Menu.CheckboxItem
                key={option.id}
                checked={chosen.includes(option.id)}
                onCheckedChange={(on) => toggle(option.id, on)}
                className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 data-highlighted:bg-muted"
              >
                <span aria-hidden className="w-4 shrink-0">
                  <Menu.CheckboxItemIndicator>✓</Menu.CheckboxItemIndicator>
                </span>
                {option.name}
              </Menu.CheckboxItem>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Changes the address without asking the server: the board already holds every ticket. */
export function FilterBar({
  filters,
  statuses,
  people,
  hasSla,
}: {
  filters: Filters;
  statuses: Option[];
  /** Whoever else holds a ticket this person can see. */
  people: Option[];
  hasSla: boolean;
}) {
  const t = useTranslations("Tickets");
  const priorities = useTranslations("Priorities");
  const states = useTranslations("SlaState");
  const search = useRef<HTMLInputElement>(null);

  // The browser's Back button changes the address under the field.
  useEffect(() => {
    const field = search.current;
    if (field && document.activeElement !== field) field.value = filters.q;
  }, [filters.q]);

  // Read from the address itself: the props may be a keystroke behind.
  function change(edit: (current: Filters) => Filters) {
    const current = readFilters(new URLSearchParams(window.location.search), statuses);
    const query = writeFilters(edit(current));
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }

  const pick = (name: "status" | "priority" | "assignee" | "sla", label: string, options: Option[]) => (
    <Pick
      label={label}
      options={options}
      chosen={filters[name]}
      toggle={(id, on) =>
        change((current) => ({
          ...current,
          [name]: on ? [...current[name], id] : current[name].filter((value) => value !== id),
        }))
      }
    />
  );

  return (
    <div role="search" className="flex flex-wrap items-center gap-2">
      <input
        ref={search}
        type="search"
        aria-label={t("search")}
        placeholder={t("search")}
        defaultValue={filters.q}
        maxLength={200}
        onChange={(event) => change((current) => ({ ...current, q: event.target.value }))}
        className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm sm:w-64"
      />
      {pick("status", t("status"), statuses)}
      {pick(
        "priority",
        t("priority"),
        PRIORITIES.map((id) => ({ id, name: priorities(id) })),
      )}
      {pick("assignee", t("assignee"), [
        { id: ME, name: t("me") },
        { id: UNASSIGNED, name: t("unassigned") },
        ...people,
      ])}
      {hasSla &&
        pick(
          "sla",
          t("sla"),
          SLA_FILTERS.map((id) => ({ id, name: states(id) })),
        )}
      {isFiltering(filters) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            change((current) => ({
              ...NO_FILTERS,
              ...Object.fromEntries(VIEW_KEYS.map((key) => [key, current[key]])),
            }));
            // The effect above leaves a focused field alone.
            if (search.current) search.current.value = "";
            search.current?.focus();
          }}
        >
          {t("clear")}
        </Button>
      )}
    </div>
  );
}
