"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  restoreBoardAction,
  restoreCommentAction,
  restoreFileAction,
  restoreGroupAction,
  restoreTicketAction,
} from "@/app/(app)/w/[workspaceId]/trash/actions";
import { Button } from "@/components/ui/button";

const RESTORE = {
  board: restoreBoardAction,
  group: restoreGroupAction,
  ticket: restoreTicketAction,
  comment: restoreCommentAction,
  file: restoreFileAction,
} as const;
const HEADING = { board: "boards", group: "groups", ticket: "tickets", comment: "comments", file: "files" } as const;

type Kind = keyof typeof RESTORE;
type Section = { kind: Kind; items: { id: string; name: string; note: string }[] };

export function TrashList({ sections, canRestore }: { sections: Section[]; canRestore: boolean }) {
  const t = useTranslations("Trash");
  const errors = useTranslations("TrashErrors");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function restore(kind: Kind, id: string) {
    setError(undefined);
    startTransition(async () => {
      const result = await RESTORE[kind](id).catch(() => undefined);
      if (!result) setError(errors("UNAVAILABLE"));
      else if (!result.ok) setError(errors(result.code));
    });
  }

  if (sections.every((section) => section.items.length === 0)) {
    return (
      <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {sections
        .filter((section) => section.items.length > 0)
        .map(({ kind, items }) => (
          <section key={kind} className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t(HEADING[kind])}</h2>
            <ul className="surface flex flex-col divide-y">
              {items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium break-words">{item.name}</p>
                    <p className="text-muted-foreground">{item.note}</p>
                  </div>
                  {canRestore && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      aria-label={t("restoreNamed", { name: item.name })}
                      onClick={() => restore(kind, item.id)}
                    >
                      <RotateCcw aria-hidden />
                      {t("restore")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}
