"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { createCommentAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { COMMENT_MAX } from "@/lib/comment";
import { hasMention } from "@/lib/mentions";
import type { Mentionable } from "@/server/tickets/mentions";
import { MentionArea } from "./mention-area";

/** `staff` offers the internal note. It stays chosen after sending: a slip must not publish one. */
export function CommentForm(props: { ticketId: string; staff: boolean; people: Mentionable[] }) {
  const { ticketId, staff, people } = props;
  const t = useTranslations("Comments");
  const errors = useTranslations("TicketErrors");
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  // A User is never named in an internal note.
  const offered = internal ? people.filter((person) => person.staff) : people;
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const bodyId = useId();
  const internalId = useId();
  const hintId = useId();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        setError(undefined);
        startTransition(async () => {
          // Whoever was chosen and is still written there.
          const mentions = offered.filter((p) => picked.includes(p.id) && hasMention(body, p.name)).map((p) => p.id);
          const input = { body, internal, mentions };
          const result = await createCommentAction(ticketId, input).catch(() => undefined);
          // What was typed stays when it is refused.
          if (result?.ok) {
            setBody("");
            setPicked([]);
          } else setError(errors(result ? result.code : "UNAVAILABLE"));
        });
      }}
      className={`flex flex-col items-start gap-2 ${internal ? "rounded-lg border border-amber-400 bg-amber-50 p-3 dark:bg-amber-950/30" : ""}`}
    >
      <Label htmlFor={bodyId}>{t("new")}</Label>
      <MentionArea
        id={bodyId}
        value={body}
        onChange={setBody}
        people={offered}
        onPick={(id) => setPicked((ids) => [...ids, id])}
        rows={3}
        maxLength={COMMENT_MAX}
        required
        readOnly={pending}
        className="w-full min-w-0 rounded-lg border border-input bg-background px-2 py-2 text-sm"
      />
      {staff && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={internalId}
            type="checkbox"
            checked={internal}
            onChange={(event) => setInternal(event.target.checked)}
            aria-describedby={hintId}
            className="size-4"
          />
          <Label htmlFor={internalId}>{t("internal")}</Label>
          <span id={hintId} className="text-muted-foreground">
            {t("internalHint")}
          </span>
        </div>
      )}
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
      <Button type="submit" size="sm" aria-busy={pending}>
        {pending ? t("sending") : t(internal ? "addInternal" : "add")}
      </Button>
    </form>
  );
}
