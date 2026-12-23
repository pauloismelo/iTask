"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

type Outcome = { ok: true } | { ok: false; code: ErrorCode };
type ErrorCode = "INVALID_NAME" | "INVALID_FOLDER" | "NAME_TAKEN" | "ARCHIVED" | "FORBIDDEN" | "SIGNED_OUT";

type Props = {
  title: ReactNode;
  confirmDelete: string;
  move: (direction: "up" | "down") => Promise<Outcome>;
  remove: () => Promise<Outcome>;
  /** The edit form; it calls done() when it has saved. */
  editor: (done: () => void) => ReactNode;
};

/** A folder or board title with what an Administrator can do to it. */
export function ItemControls({ title, confirmDelete, move, remove, editor }: Props) {
  const t = useTranslations("Boards");
  const errors = useTranslations("BoardErrors");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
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
            {editing ? t("cancel") : t("edit")}
          </Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => move("up"))}>
            {t("moveUp")}
          </Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => move("down"))}>
            {t("moveDown")}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={pending}
            onClick={() => window.confirm(confirmDelete) && run(remove)}
          >
            {t("delete")}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {editing && <div className="max-w-sm">{editor(() => setEditing(false))}</div>}
    </div>
  );
}
