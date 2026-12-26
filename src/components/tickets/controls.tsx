"use client";

import { Hand, Pencil, Plus, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useOptimistic, useState, useTransition } from "react";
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
import {
  type CellValue,
  type ColumnType,
  type Person,
  type StoredFile,
  type Timeline,
  VALUE_TEXT_MAX,
} from "@/lib/column";
import { type BoardColor, FILL } from "@/lib/board-colors";
import { DESCRIPTION_MAX, PRIORITIES, TITLE_MAX } from "@/lib/ticket";
import { FileList } from "./file-list";
import { ACCEPT } from "./file-picker";
import { PRIORITY_COLOR } from "./tag";
import { uploadFiles } from "./upload";
import { Conflict, useHeld } from "./use-held";
import { ValueText } from "./value-text";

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
      // The field itself says that someone else changed it, and shows what to.
      if (result?.code !== "CHANGED") setError(message);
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
      className={`h-8 w-full pointer-coarse:h-11 ${
        color
          ? `min-w-0 rounded-sm border-0 px-2 text-center font-medium outline-offset-2 [text-align-last:center] ${FILL[color as BoardColor]}`
          : "control"
      }`}
    >
      {options.map((option) => (
        <option key={option.id} value={option.id} className="bg-background text-foreground">
          {option.name}
        </option>
      ))}
    </select>
  );

  return (
    <span className="block">
      {select}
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
          <Hand aria-hidden />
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
  const query = useSearchParams().toString();
  const [editing, setEditing] = useState(false);
  // Set once the field has been open, so closing it gives the focus back to the button.
  const [returning, setReturning] = useState(false);

  if (editing) {
    return <TitleForm ticketId={ticketId} number={number} title={title} close={() => setEditing(false)} />;
  }
  return (
    <span className="block">
      <Link
        href={keepQuery && query ? `${href}?${query}` : href}
        scroll={false}
        className="font-medium underline-offset-4 hover:text-primary hover:underline"
      >
        {title}
        <LinkPending />
      </Link>
      {canEdit && (
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-1 align-middle text-muted-foreground"
          title={t("rename")}
          aria-label={t("renameOf", { number })}
          autoFocus={returning}
          onClick={() => {
            setReturning(true);
            setEditing(true);
          }}
        >
          <Pencil aria-hidden />
        </Button>
      )}
    </span>
  );
}

/** Renaming in the table. It starts from the title as it is when opened. */
function TitleForm({
  ticketId,
  number,
  title,
  close,
}: {
  ticketId: string;
  number: number;
  title: string;
  close: () => void;
}) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();
  const held = useHeld(title);

  function save(expected: string) {
    run(
      () => updateTicketAction(ticketId, { title: held.text, expected: { title: expected } }),
      undefined,
      () => {
        held.finish(true);
        close();
      },
      () => held.finish(false),
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (held.conflict || pending) return;
        held.start();
        save(held.seen);
      }}
      className="flex min-w-0 flex-col gap-1"
    >
      <input
        value={held.text}
        onChange={(event) => held.type(event.target.value)}
        maxLength={TITLE_MAX}
        required
        autoFocus
        autoComplete="off"
        readOnly={pending}
        aria-label={t("titleOf", { number })}
        onKeyDown={(event) => event.key === "Escape" && close()}
        className="control h-8 w-full"
      />
      {held.conflict && (
        <Conflict
          theirs={title}
          onKeep={() => {
            held.keep();
            save(title);
          }}
          onUse={held.use}
        />
      )}
      {message}
    </form>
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
  const held = useHeld(value);
  const props = {
    id,
    value: held.text,
    onChange: (event: { target: { value: string } }) => held.type(event.target.value),
  };

  function save(expected: string) {
    run(
      () => updateTicketAction(ticketId, { [field]: held.text, expected: { [field]: expected } }),
      undefined,
      () => held.finish(true),
      () => held.finish(false),
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (held.conflict || pending) return;
    held.start();
    save(held.seen);
  }

  return (
    <form onSubmit={submit} className="flex flex-col items-start gap-2">
      <Label htmlFor={id}>{t(field)}</Label>
      {field === "title" ? (
        <input {...props} maxLength={TITLE_MAX} required autoComplete="off" className="control h-9 w-full" />
      ) : (
        <textarea {...props} rows={6} maxLength={DESCRIPTION_MAX} className="control w-full py-2" />
      )}
      {held.conflict && (
        <Conflict
          theirs={value}
          onKeep={() => {
            held.keep();
            save(value);
          }}
          onUse={held.use}
        />
      )}
      {message}
      {held.text !== value && !held.conflict && (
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
  save: (value: string, expected: string) => Promise<Outcome>;
}) {
  const { run, pending, message } = useChange();
  const held = useHeld(value);

  function send(expected: string) {
    run(
      () => save(held.text, expected),
      undefined,
      () => held.finish(true),
      () => held.finish(false),
    );
  }

  function commit(input: HTMLInputElement) {
    if (input.validity.badInput || held.conflict || held.text === held.seen) return;
    held.start();
    send(held.seen);
  }

  return (
    <span className="block">
      <input
        type={INPUT_TYPE[type]}
        step={type === "NUMBER" ? "any" : undefined}
        maxLength={type === "TEXT" ? VALUE_TEXT_MAX : undefined}
        value={held.text}
        onChange={(event) => held.type(event.target.value)}
        aria-label={label}
        aria-busy={pending}
        autoComplete="off"
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(event.currentTarget);
          // Only when there is something to undo: otherwise Escape still closes the panel.
          if (event.key === "Escape" && held.text !== held.seen) {
            held.use();
            event.stopPropagation();
          }
        }}
        className="control h-8 w-full"
      />
      {held.conflict && (
        <Conflict
          theirs={value && <ValueText type={type} value={value} />}
          onKeep={() => {
            held.keep();
            send(value);
          }}
          onUse={held.use}
        />
      )}
      {message}
    </span>
  );
}

/** A pair of dates as one typed text, with nothing between them when both are empty. */
const pair = (text: string): Timeline => {
  const [start, end] = text.split("/");
  return { start, end };
};

/** Two dates saved together, on leaving the pair or pressing Enter. */
function TimelineValue({
  label,
  value,
  save,
}: {
  label: string;
  value?: Timeline;
  save: (value: Timeline, expected: Timeline) => Promise<Outcome>;
}) {
  const t = useTranslations("Tickets");
  const { run, pending, message } = useChange();
  const held = useHeld(`${value?.start ?? ""}/${value?.end ?? ""}`);
  const shown = pair(held.text);

  function send(expected: Timeline) {
    run(
      () => save(shown, expected),
      undefined,
      () => held.finish(true),
      () => held.finish(false),
    );
  }

  function commit(fields: HTMLElement) {
    const halfTyped = [...fields.querySelectorAll("input")].some((input) => input.validity.badInput);
    if (halfTyped || held.conflict || held.text === held.seen) return;
    held.start();
    send(pair(held.seen));
  }

  return (
    <span className="block">
      <span
        role="group"
        aria-label={label}
        aria-busy={pending}
        className="flex flex-wrap gap-1"
        onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && commit(event.currentTarget)}
        onKeyDown={(event) => event.key === "Enter" && commit(event.currentTarget)}
      >
        {(["start", "end"] as const).map((side) => (
          <input
            key={side}
            type="date"
            value={shown[side]}
            onChange={(event) =>
              held.type(
                `${side === "start" ? event.target.value : shown.start}/${side === "end" ? event.target.value : shown.end}`,
              )
            }
            aria-label={t(side === "start" ? "startOf" : "endOf", { label })}
            className="control h-8 flex-1"
          />
        ))}
      </span>
      {held.conflict && (
        <Conflict
          theirs={value && <ValueText type="TIMELINE" value={value} />}
          onKeep={() => {
            held.keep();
            send(value ?? { start: "", end: "" });
          }}
          onUse={held.use}
        />
      )}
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
              <X aria-hidden />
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
        className="file-control text-xs"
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
  const save = (next: string | Timeline, expected?: string | Timeline) =>
    setValueAction(ticketId, column.id, next, expected);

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
      <Choice
        label={label}
        value={person?.id ?? ""}
        options={[{ id: "", name: t("nobody") }, ...known]}
        save={(id) => save(id)}
      />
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
          className="control h-9 flex-1"
        />
        <Button type="submit" size="sm" aria-busy={pending}>
          <Plus aria-hidden />
          {t("addSubitem")}
        </Button>
      </div>
      {message}
    </form>
  );
}
