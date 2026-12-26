"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { listTickets } from "@/server/tickets/service";
import { ValueEditor } from "./controls";

type Table = Awaited<ReturnType<typeof listTickets>>;
type Ticket = Table["groups"][number]["tickets"][number];

// One function for every drawing: a new one would be called again, and take the keyboard from the
// date being typed.
const focusOnOpen = (element: HTMLElement | null) => element?.focus();

/** The button a ticket's date fields were opened from, wherever the ticket is now. */
export const dateButtonId = (ticketId: string) => `dates-${ticketId}`;

/** A ticket's date fields, apart from the days, so they stay while the ticket moves. */
export function DatePanel({
  boardId,
  ticket,
  column,
  onRemove,
  onClose,
}: {
  boardId: string;
  ticket: Ticket;
  column: Table["columns"][number];
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Dates");

  function close() {
    onClose();
    requestAnimationFrame(() => document.getElementById(dateButtonId(ticket.id))?.focus());
  }

  return (
    <section
      // Drawn anew for each ticket and column, which also brings the keyboard and the page to it.
      key={`${ticket.id}-${column.id}`}
      aria-label={t("datesOf", { number: ticket.number })}
      tabIndex={-1}
      ref={focusOnOpen}
      onKeyDown={(event) => event.key === "Escape" && close()}
      className="surface flex flex-col items-start gap-2 p-3"
    >
      <h3 className="font-medium break-words">
        #{ticket.number} {ticket.title}
      </h3>
      <div className="w-full max-w-sm">
        <ValueEditor
          boardId={boardId}
          ticketId={ticket.id}
          column={column}
          label={t("fieldOf", { column: column.name, number: ticket.number })}
          value={ticket.values[column.id]}
          people={[]}
        />
      </div>
      <span className="flex gap-2">
        {ticket.values[column.id] !== undefined && (
          <Button
            variant="outline"
            size="sm"
            // Not leaving the field first: that would save it, then find the date changed.
            onPointerDown={(event) => event.preventDefault()}
            onClick={onRemove}
          >
            {t("removeDate")}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={close}>
          {t("close")}
        </Button>
      </span>
    </section>
  );
}

/** Opens a ticket's date fields, by keyboard and on a phone too. */
export function DateButton({
  ticket,
  open,
  first = true,
  onOpen,
}: {
  ticket: Ticket;
  open: boolean;
  /** A ticket drawn on several days has several buttons, and one that the keyboard returns to. */
  first?: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("Dates");
  return (
    <Button
      id={first ? dateButtonId(ticket.id) : undefined}
      variant="ghost"
      size="icon-xs"
      aria-label={t("datesOf", { number: ticket.number })}
      aria-expanded={open}
      onClick={onOpen}
    >
      <Pencil aria-hidden />
    </Button>
  );
}
