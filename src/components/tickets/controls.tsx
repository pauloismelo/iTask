"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import {
  addColumnFilesAction,
  assignTicketAction,
  createSubitemAction,
  moveTicketAction,
  removeColumnFileAction,
  setValueAction,
  takeTicketAction,
  updateTicketAction,
} from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { LinkPending } from "@/components/shell/link-pending";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { type CellValue, type ColumnType, type Person, type StoredFile, type Timeline, VALUE_TEXT_MAX } from "@/lib/column";
import { DESCRIPTION_MAX, PRIORITIES, TITLE_MAX } from "@/lib/ticket";
import { FileList } from "./file-list";
import { ACCEPT } from "./file-picker";
import { PRIORITY_COLOR, Tag } from "./tag";
import { uploadFiles } from "./upload";

const control = "min-w-0 max-w-full rounded-lg border border-input bg-background px-2 text-sm";

type Outcome =
  | Awaited<ReturnType<typeof updateTicketAction>>
  | Awaited<ReturnType<typeof addColumnFilesAction>>
  | Extract<Awaited<ReturnType<typeof uploadFiles>>, { ok: false }>;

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
  keepQuery,
  canEdit,
}: {
  ticketId: string;
  number: number;
  title: string;
  href: string;
  /** Adds the board's search and filters, where the address does not carry them yet. */
  keepQuery?: boolean;
  canEdit: boolean;
}) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();
  const query = useSearchParams().toString();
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
      <Link
        href={keepQuery && query ? `${href}?${query}` : href}
        scroll={false}
        className="font-medium underline-offset-4 hover:underline"
      >
        {title}
        <LinkPending />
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
  // Untouched, or saved as typed, it follows the server. What is being typed stays.
  const [held, setHeld] = useState({ from: value, text: value });
  if (held.from !== value) {
    const follows = held.text === held.from || held.text.trim() === value;
    setHeld({ from: value, text: follows ? value : held.text });
  }
  const { text } = held;
  const setText = (next: string) => setHeld((current) => ({ ...current, text: next }));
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

const INPUT_TYPE = { TEXT: "text", NUMBER: "number", DATE: "date" } as const;

/**
 * A typed cell: saved on leaving it or pressing Enter, undone by Escape. A half-typed number or
 * date reads as empty, so it is left alone rather than saved as a removal.
 */
function TypedValue({
  type,
  label,
  value,
  save,
}: {
  type: keyof typeof INPUT_TYPE;
  label: string;
  value: string;
  save: (value: string) => Promise<Outcome>;
}) {
  const { run, pending, message } = useChange();
  const field = useRef<HTMLInputElement>(null);
  // What the field last held that was saved, or sent to be.
  const sent = useRef(value);

  // A field that is focused but untouched follows too, or leaving it would save the old value back.
  useEffect(() => {
    const input = field.current!;
    const untouched = input.value === sent.current && !input.validity.badInput;
    sent.current = value;
    if (untouched || document.activeElement !== input) input.value = value;
  }, [value]);

  function commit() {
    const input = field.current!;
    if (input.validity.badInput || input.value === sent.current) return;
    const next = input.value;
    const previous = sent.current;
    sent.current = next;
    run(
      () => save(next),
      undefined,
      undefined,
      () => (sent.current = previous),
    );
  }

  return (
    <span className="block">
      <input
        ref={field}
        type={INPUT_TYPE[type]}
        step={type === "NUMBER" ? "any" : undefined}
        maxLength={type === "TEXT" ? VALUE_TEXT_MAX : undefined}
        defaultValue={value}
        aria-label={label}
        aria-busy={pending}
        autoComplete="off"
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          // Only when there is something to undo: otherwise Escape still closes the panel.
          if (event.key === "Escape" && event.currentTarget.value !== sent.current) {
            event.currentTarget.value = sent.current;
            event.stopPropagation();
          }
        }}
        className={`${control} h-8 w-full`}
      />
      {message}
    </span>
  );
}

/** Two dates saved together, on leaving the pair or pressing Enter. */
function TimelineValue({
  label,
  value,
  save,
}: {
  label: string;
  value?: Timeline;
  save: (value: Timeline) => Promise<Outcome>;
}) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();
  const fields = useRef<HTMLSpanElement>(null);
  const start = value?.start ?? "";
  const end = value?.end ?? "";
  const sent = useRef(`${start}/${end}`);
  const inputs = () => [...fields.current!.querySelectorAll("input")];

  useEffect(() => {
    const [first, last] = inputs();
    const untouched =
      `${first.value}/${last.value}` === sent.current && !first.validity.badInput && !last.validity.badInput;
    sent.current = `${start}/${end}`;
    if (!untouched && fields.current!.contains(document.activeElement)) return;
    first.value = start;
    last.value = end;
  }, [start, end]);

  function commit() {
    const [first, last] = inputs();
    const next = `${first.value}/${last.value}`;
    if (first.validity.badInput || last.validity.badInput || next === sent.current) return;
    const previous = sent.current;
    sent.current = next;
    run(
      () => save({ start: first.value, end: last.value }),
      undefined,
      undefined,
      () => (sent.current = previous),
    );
  }

  return (
    <span className="block">
      <span
        ref={fields}
        role="group"
        aria-label={label}
        aria-busy={pending}
        className="flex flex-wrap gap-1"
        onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && commit()}
        onKeyDown={(event) => event.key === "Enter" && commit()}
      >
        {(["start", "end"] as const).map((side) => (
          <input
            key={side}
            type="date"
            defaultValue={side === "start" ? start : end}
            aria-label={t(side === "start" ? "startOf" : "endOf", { label })}
            className={`${control} h-8 flex-1`}
          />
        ))}
      </span>
      {message}
    </span>
  );
}

/** The files of a File column. Choosing files sends them, as any other value is saved on change. */
function FileValue({
  to,
  columnId,
  label,
  files,
}: {
  to: { boardId: string; ticketId: string };
  columnId: string;
  label: string;
  files: StoredFile[];
}) {
  const t = useTranslations("Files");
  const { run, pending, message } = useChange();

  function add(chosen: File[]) {
    if (chosen.length === 0) return;
    run(async () => {
      const sent = await uploadFiles(to, chosen);
      return sent.ok ? addColumnFilesAction(to.ticketId, columnId, sent.ids) : sent;
    });
  }

  return (
    <span className="flex min-w-0 flex-col gap-1">
      {files.length > 0 && (
        <FileList
          files={files}
          action={(file) => (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-label={t("removeNamed", { name: file.name })}
              disabled={pending}
              onClick={() => run(() => removeColumnFileAction(file.id))}
            >
              {t("remove")}
            </Button>
          )}
        />
      )}
      <input
        type="file"
        multiple
        accept={ACCEPT}
        aria-label={t("addTo", { label })}
        aria-busy={pending}
        disabled={pending}
        onChange={(event) => {
          add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
        className="max-w-full text-xs file:mr-2 file:rounded-lg file:border file:border-input file:bg-background file:px-2 file:py-1"
      />
      {pending && (
        <span role="status" className="text-muted-foreground">
          {t("sending")}
        </span>
      )}
      {message}
    </span>
  );
}

/** The editor of one custom column of a ticket. */
export function ValueEditor({
  boardId,
  ticketId,
  column,
  label,
  value,
  people,
}: {
  boardId: string;
  ticketId: string;
  column: { id: string; type: ColumnType };
  label: string;
  value?: CellValue;
  people: Person[];
}) {
  const t = useTranslations("Tickets");
  const save = (next: string | Timeline) => setValueAction(ticketId, column.id, next);

  if (column.type === "FILE") {
    const files = (value as StoredFile[] | undefined) ?? [];
    return <FileValue to={{ boardId, ticketId }} columnId={column.id} label={label} files={files} />;
  }
  if (column.type === "TIMELINE") {
    return <TimelineValue label={label} value={value as Timeline | undefined} save={save} />;
  }
  if (column.type === "PERSON") {
    const person = value as Person | undefined;
    // Someone who has since left keeps their name until another is chosen.
    const known = person && !people.some((p) => p.id === person.id) ? [person, ...people] : people;
    return (
      <Choice label={label} value={person?.id ?? ""} options={[{ id: "", name: t("nobody") }, ...known]} save={save} />
    );
  }
  return <TypedValue type={column.type} label={label} value={(value as string | undefined) ?? ""} save={save} />;
}

/** The field stays, with the focus, so several can be typed one after another. */
export function AddSubitem({ parentId }: { parentId: string }) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();
  const id = useId();
  const [title, setTitle] = useState("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        run(
          () => createSubitemAction(parentId, { title }),
          undefined,
          () => setTitle(""),
        );
      }}
      className="flex flex-col gap-2"
    >
      <Label htmlFor={id}>{t("newSubitem")}</Label>
      <div className="flex gap-2">
        <input
          id={id}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={TITLE_MAX}
          required
          autoComplete="off"
          className={`${control} h-8 flex-1`}
        />
        <Button type="submit" size="sm" aria-busy={pending}>
          {t("addSubitem")}
        </Button>
      </div>
      {message}
    </form>
  );
}
