"use client";

import { Trash2 } from "lucide-react";
import { unstable_rethrow, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { deleteTicketAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { Button } from "@/components/ui/button";

/** For Administrators. `board` is given for the ticket on screen: it is left for its board. */
export function DeleteButton({
  ticketId,
  number,
  board,
  subitem = !board,
}: {
  ticketId: string;
  number: number;
  board?: { workspaceId: string; boardId: string };
  subitem?: boolean;
}) {
  const t = useTranslations("Tickets");
  const errors = useTranslations("TicketErrors");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const query = useSearchParams().toString();

  function remove() {
    if (!window.confirm(t(subitem ? "confirmDeleteSubitem" : "confirmDelete", { number }))) return;
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await deleteTicketAction(ticketId, board && { ...board, query });
        if (result && !result.ok) setError(errors(result.code));
      } catch (failure) {
        // The redirect to the board arrives as a thrown value.
        unstable_rethrow(failure);
        setError(errors("UNAVAILABLE"));
      }
    });
  }

  return (
    <span className="flex flex-col items-start gap-1">
      <Button
        variant="destructive"
        size="sm"
        disabled={pending}
        aria-label={t("deleteNamed", { number })}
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
