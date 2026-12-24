"use client";

import { useTranslations } from "next-intl";
import { type ComponentProps, type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { mentionQuery } from "@/lib/mentions";

export type Person = { id: string; name: string };

type Props = Omit<ComponentProps<"textarea">, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  /** Who is offered after an "@". */
  people: Person[];
  onPick: (id: string) => void;
};

/** A textarea that offers people to mention, chosen with the arrows and Enter, or by pointing. */
export function MentionArea({ value, onChange, people, onPick, onKeyDown, ...props }: Props) {
  const t = useTranslations("Comments");
  const field = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  // Where the list was closed with Escape: it stays closed for that "@".
  const [dismissed, setDismissed] = useState<number>();
  const moveTo = useRef<number>(undefined);
  const listId = useId();

  const typed = mentionQuery(value, caret);
  const found =
    typed && typed.start !== dismissed
      ? people.filter((person) => person.name.toLowerCase().includes(typed.query.toLowerCase())).slice(0, 8)
      : [];
  const current = Math.min(active, found.length - 1);

  useLayoutEffect(() => {
    if (moveTo.current === undefined) return;
    field.current?.setSelectionRange(moveTo.current, moveTo.current);
    moveTo.current = undefined;
  }, [value]);

  function choose(person: Person) {
    const before = `${value.slice(0, typed!.start)}@${person.name} `;
    moveTo.current = before.length;
    // The list does not come back for the name just written.
    setDismissed(typed!.start);
    setCaret(before.length);
    onPick(person.id);
    onChange(before + value.slice(caret));
    field.current?.focus();
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (found.length === 0) return onKeyDown?.(event);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + found.length) % found.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      choose(found[current]);
    } else if (event.key === "Escape") {
      // Closes the list, not the panel.
      event.stopPropagation();
      setDismissed(typed!.start);
    } else {
      return onKeyDown?.(event);
    }
    event.preventDefault();
  }

  return (
    <>
      <textarea
        {...props}
        ref={field}
        value={value}
        aria-autocomplete="list"
        aria-controls={found.length ? listId : undefined}
        aria-activedescendant={found.length ? `${listId}-${current}` : undefined}
        onChange={(event) => {
          const next = mentionQuery(event.target.value, event.target.selectionStart);
          if (next?.start !== dismissed) setDismissed(undefined);
          setActive(0);
          setCaret(event.target.selectionStart);
          onChange(event.target.value);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
        onKeyDown={keyDown}
      />
      {found.length > 0 && (
        <ul id={listId} role="listbox" aria-label={t("mention")} className="w-full rounded-lg border bg-background p-1">
          {found.map((person, index) => (
            <li
              key={person.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === current}
              // The field keeps the focus.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(person)}
              className="cursor-pointer rounded-md px-2 py-1 aria-selected:bg-muted"
            >
              {person.name}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
