"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useOptimistic, useState, useTransition } from "react";
import {
  assignTicketAction,
  moveTicketAction,
  takeTicketAction,
  updateTicketAction,
} from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DESCRIPTION_MAX, PRIORITIES, TITLE_MAX } from "@/lib/ticket";
import { PRIORITY_COLOR, Tag } from "./tag";

const control = "min-w-0 max-w-full rounded-lg border border-input bg-background px-2 text-sm";

type Outcome = Awaited<ReturnType<typeof updateTicketAction>>;

/** Runs one change and keeps the message when it is refused. */
function useChange() {
  const errors = useTranslations("TicketErrors");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function run(
    action: () => Promise<Outcome>,
    before?: () => void,
    after?: () => void,
    refused?: (message: string) => void,
  ) {
    setError(undefined);
    startTransition(async () => {
      before?.();
      const result = await action().catch(() => undefined);
      if (result?.ok) return after?.();
      const message = errors(result ? result.code : "UNAVAILABLE");
      setError(message);
      refused?.(message);
    });
  }

  const message = error && (
    <span role="alert" className="block text-destructive">
      {error}
    </span>
  );
  return { run, pending, message };
}

type Option = { id: string; name: string; color?: string };

/** A value that saves as soon as another is chosen. It shows the choice while the server works. */
function Choice({
  label,
  value,
  options,
  save,
}: {
  label: string;
  value: string;
  options: Option[];
  save: (value: string) => Promise<Outcome>;
}) {
  const { run, pending, message } = useChange();
  const [shown, show] = useOptimistic(value);
  const color = options.find((option) => option.id === shown)?.color;
  const select = (
    <select
      aria-label={label}
      value={shown}
      // Not disabled while saving: that would drop the keyboard's focus.
      aria-busy={pending}
      onChange={(event) => {
        const next = event.target.value;
        run(
          () => save(next),
          () => show(next),
        );
      }}
      className={`${control} h-8 w-full`}
    >
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}
        </option>
      ))}
    </select>
  );

  return (
    <span className="block">
      {color ? (
        <span className="flex items-center gap-2">
          <Tag color={color}>{null}</Tag>
          {select}
        </span>
      ) : (
        select
      )}
      {message}
    </span>
  );
}

export function StatusChoice(props: { ticketId: string; label: string; value: string; statuses: Option[] }) {
  return (
    <Choice
      label={props.label}
      value={props.value}
      options={props.statuses}
      save={(statusId) => updateTicketAction(props.ticketId, { statusId })}
    />
  );
}

export function PriorityChoice({ ticketId, label, value }: { ticketId: string; label: string; value: string }) {
  const t = useTranslations("Priorities");
  return (
    <Choice
      label={label}
      value={value}
      options={PRIORITIES.map((id) => ({ id, name: t(id), color: PRIORITY_COLOR[id] }))}
      save={(priority) => updateTicketAction(ticketId, { priority })}
    />
  );
}

export function GroupChoice(props: { ticketId: string; label: string; value: string; groups: Option[] }) {
  return (
    <Choice
      label={props.label}
      value={props.value}
      // Colors belong to the group's bar in the table.
      options={props.groups.map(({ id, name }) => ({ id, name }))}
      save={(groupId) => moveTicketAction(props.ticketId, groupId)}
    />
  );
}

/**
 * Who holds the ticket. An Administrator chooses anyone; a Technical takes a free one. It is one
 * component for every case, so "someone else took it" stays on screen after the name appears.
 */
export function Assignee({
  ticketId,
  label,
  takeLabel,
  assignee,
  people,
  canTake,
  onRefused,
}: {
  ticketId: string;
  label: string;
  takeLabel: string;
  assignee: Option | null;
  /** Given to Administrators only. */
  people?: Option[];
  canTake: boolean;
  /** For a table that may stop showing this row, and the message with it. */
  onRefused?: (message: string) => void;
}) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();

  if (people) {
    // Someone who has since lost access keeps their name here until reassigned.
    const known = assignee && !people.some((person) => person.id === assignee.id) ? [assignee, ...people] : people;
    return (
      <Choice
        label={label}
        value={assignee?.id ?? ""}
        options={[{ id: "", name: t("unassigned") }, ...known]}
        save={(id) => assignTicketAction(ticketId, id || null)}
      />
    );
  }
  return (
    <span className="block">
      {assignee?.name ?? t("unassigned")}
      {!assignee && canTake && (
        <Button
          variant="outline"
          size="xs"
          className="ml-2"
          aria-label={takeLabel}
          disabled={pending}
          onClick={() => run(() => takeTicketAction(ticketId), undefined, undefined, onRefused)}
        >
          {t("take")}
        </Button>
      )}
      {message}
    </span>
  );
}

/** The title in the table: a link to the ticket, and for staff a way to rename it in place. */
export function TitleCell({
  ticketId,
  number,
  title,
  href,
  canEdit,
}: {
  ticketId: string;
  number: number;
  title: string;
  href: string;
  canEdit: boolean;
}) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();
  const [editing, setEditing] = useState(false);
  // Set once the field has been open, so closing it gives the focus back to the button.
  const [returning, setReturning] = useState(false);

  if (editing) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const next = String(new FormData(event.currentTarget).get("title"));
          run(
            () => updateTicketAction(ticketId, { title: next }),
            undefined,
            () => setEditing(false),
          );
        }}
      >
        <input
          name="title"
          defaultValue={title}
          maxLength={TITLE_MAX}
          required
          autoFocus
          autoComplete="off"
          readOnly={pending}
          aria-label={t("titleOf", { number })}
          onKeyDown={(event) => event.key === "Escape" && setEditing(false)}
          className={`${control} h-8 w-full`}
        />
        {message}
      </form>
    );
  }
  return (
    <span className="block">
      <Link href={href} scroll={false} className="font-medium underline-offset-4 hover:underline">
        {title}
      </Link>
      {canEdit && (
        <Button
          variant="ghost"
          size="xs"
          className="ml-2 text-muted-foreground"
          aria-label={t("renameOf", { number })}
          autoFocus={returning}
          onClick={() => {
            setReturning(true);
            setEditing(true);
          }}
        >
          {t("rename")}
        </Button>
      )}
    </span>
  );
}

/** The title or description in the panel: typed freely, then saved with a button. */
export function TextEditor({
  ticketId,
  field,
  value,
}: {
  ticketId: string;
  field: "title" | "description";
  value: string;
}) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();
  const id = useId();
  const [text, setText] = useState(value);
  const props = {
    id,
    value: text,
    onChange: (event: { target: { value: string } }) => setText(event.target.value),
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    run(() => updateTicketAction(ticketId, { [field]: text }));
  }

  return (
    <form onSubmit={submit} className="flex flex-col items-start gap-2">
      <Label htmlFor={id}>{t(field)}</Label>
      {field === "title" ? (
        <input {...props} maxLength={TITLE_MAX} required autoComplete="off" className={`${control} h-8 w-full`} />
      ) : (
        <textarea {...props} rows={6} maxLength={DESCRIPTION_MAX} className={`${control} w-full py-2`} />
      )}
      {message}
      {text !== value && (
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t("saving") : t(field === "title" ? "saveTitle" : "saveDescription")}
        </Button>
      )}
    </form>
  );
}
