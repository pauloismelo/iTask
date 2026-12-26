"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { deleteFileAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { Button } from "@/components/ui/button";

/** For Administrators. The file goes to the trash. */
export function DeleteFileButton({ fileId, name }: { fileId: string; name: string }) {
  const t = useTranslations("Files");
  const errors = useTranslations("TicketErrors");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove() {
    if (!window.confirm(t("confirmDelete", { name }))) return;
    setError(undefined);
    startTransition(async () => {
      const result = await deleteFileAction(fileId).catch(() => undefined);
      if (!result?.ok) setError(errors(result ? result.code : "UNAVAILABLE"));
    });
  }

  return (
    <span className="flex shrink-0 items-baseline gap-2">
      <Button
        type="button"
        variant="ghost"
        size="xs"
        aria-label={t("deleteNamed", { name })}
        disabled={pending}
        onClick={remove}
      >
        <Trash2 aria-hidden />
        {t("delete")}
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
