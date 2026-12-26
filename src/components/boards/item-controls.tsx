"use client";

import { ArrowDown, ArrowUp, Pencil, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type Outcome = { ok: true } | { ok: false; code: ErrorCode };
type ErrorCode =
  | "INVALID_NAME"
  | "INVALID_INPUT"
  | "INVALID_FOLDER"
  | "NAME_TAKEN"
  | "LAST_GROUP"
  | "LAST_OF_MEANING"
  | "NEEDS_TARGET"
  | "ARCHIVED"
  | "FORBIDDEN"
  | "SIGNED_OUT";

type Props = {
  title: ReactNode;
  confirmDelete: string;
  move: (direction: "up" | "down") => Promise<Outcome>;
  remove: (targetId?: string) => Promise<Outcome>;
  /** Set when something uses the item: Delete then asks where it goes. */
  replacement?: { label: string; options: { id: string; name: string }[] };
  /** The edit form; it calls done() when it has saved. */
  editor: (done: () => void) => ReactNode;
};

/** A folder or board title with what an Administrator can do to it. */
export function ItemControls({ title, confirmDelete, move, remove, replacement, editor }: Props) {
  const t = useTranslations("Boards");
  const errors = useTranslations("BoardErrors");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
  const [replacing, setReplacing] = useState(false);
  const [target, setTarget] = useState("");
  const targetId = useId();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<Outcome>) {
    setError(undefined);
    startTransition(async () => {
      const result = await action().catch(() => undefined);
      if (!result) setError(errors("UNAVAILABLE"));
      else if (!result.ok) setError(errors(result.code));
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 break-words">{title}</div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? <X aria-hidden /> : <Pencil aria-hidden />}
            {editing ? t("cancel") : t("edit")}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("moveUp")}
            title={t("moveUp")}
            disabled={pending}
            onClick={() => run(() => move("up"))}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("moveDown")}
            title={t("moveDown")}
            disabled={pending}
            onClick={() => run(() => move("down"))}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            size="sm"
            disabled={pending}
            aria-expanded={replacement ? replacing : undefined}
            onClick={() => {
              if (replacement) setReplacing(!replacing);
              else if (window.confirm(confirmDelete)) run(() => remove());
            }}
          >
            <Trash2 aria-hidden />
            {t("delete")}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {replacement && replacing && (
        <div className="flex max-w-sm flex-col gap-2">
          <Label htmlFor={targetId}>{replacement.label}</Label>
          <select
            id={targetId}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            className="control h-9"
          >
            <option value="" />
            {replacement.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
          <Button variant="destructive" size="sm" disabled={pending} onClick={() => run(() => remove(target))}>
            {t("delete")}
          </Button>
        </div>
      )}
      {editing && <div className="max-w-sm">{editor(() => setEditing(false))}</div>}
    </div>
  );
}
