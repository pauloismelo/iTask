"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useId, useState, useTransition } from "react";
import { deleteCommentAction, updateCommentAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { COMMENT_MAX } from "@/lib/comment";
import { hasMention } from "@/lib/mentions";
import { MentionArea, type Person } from "./mention-area";

type Props = {
  commentId: string;
  body: string;
  canEdit: boolean;
  canDelete: boolean;
  /** With files the text may be left empty. */
  hasFiles: boolean;
  /** Who the text mentions, and who else may be. */
  mentioned: Person[];
  people: Person[];
  /** The text as it is read. */
  children: ReactNode;
};

const Editing = createContext<(commentId: string | undefined) => void>(() => {});

/** Around the list: says so when the comment being edited is no longer in it. */
export function EditingNotice({ present, children }: { present: string[]; children: ReactNode }) {
  const t = useTranslations("Comments");
  const [editing, setEditing] = useState<string>();

  return (
    <Editing value={setEditing}>
      {editing && !present.includes(editing) && <p role="alert">{t("deletedWhileEditing")}</p>}
      {children}
    </Editing>
  );
}

/** A comment's text, with what this person may do to it. */
export function CommentText(props: Props) {
  const { commentId, body, canEdit, canDelete, hasFiles, mentioned, people, children } = props;
  const t = useTranslations("Comments");
  const errors = useTranslations("TicketErrors");
  const [draft, setDraft] = useState<string>();
  const nowEditing = useContext(Editing);
  // Set once the field has been open, so closing it gives the focus back to the button.
  const [returning, setReturning] = useState(false);
  const [error, setError] = useState<string>();
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const id = useId();

  function run(action: () => ReturnType<typeof deleteCommentAction>, done?: () => void) {
    if (pending) return;
    setError(undefined);
    startTransition(async () => {
      const result = await action().catch(() => undefined);
      if (result?.ok) done?.();
      else setError(errors(result ? result.code : "UNAVAILABLE"));
    });
  }

  const close = () => {
    setError(undefined);
    setDraft(undefined);
    nowEditing(undefined);
  };
  const message = error && (
    <span role="alert" className="text-destructive">
      {error}
    </span>
  );

  if (draft !== undefined) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // Those mentioned before or chosen now, if still written there.
          const kept = mentioned.map((person) => person.id);
          const all = [...mentioned, ...people.filter((person) => !kept.includes(person.id))];
          const mentions = all
            .filter((p) => (kept.includes(p.id) || picked.includes(p.id)) && hasMention(draft, p.name))
            .map((p) => p.id);
          run(() => updateCommentAction(commentId, { body: draft, mentions }), close);
        }}
        className="flex flex-col items-start gap-2"
      >
        <Label htmlFor={id} className="sr-only">
          {t("text")}
        </Label>
        <MentionArea
          id={id}
          value={draft}
          onChange={setDraft}
          people={people}
          onPick={(person) => setPicked((ids) => [...ids, person])}
          onKeyDown={(event) => {
            // Leaves the editing, not the panel.
            if (event.key !== "Escape") return;
            event.stopPropagation();
            close();
          }}
          rows={3}
          maxLength={COMMENT_MAX}
          required={!hasFiles}
          autoFocus
          readOnly={pending}
          className="control w-full py-2"
        />
        {message}
        <div className="flex gap-2">
          <Button type="submit" size="sm" aria-busy={pending}>
            {pending ? t("saving") : t("save")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={close}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    );
  }
  return (
    <>
      {children}
      {(canEdit || canDelete) && (
        <div className="flex gap-1">
          {canEdit && (
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              aria-label={t("editNamed")}
              autoFocus={returning}
              onClick={() => {
                setReturning(true);
                setDraft(body);
                nowEditing(commentId);
              }}
            >
              <Pencil aria-hidden />
              {t("edit")}
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="xs"
              className="text-destructive"
              aria-label={t("deleteNamed")}
              disabled={pending}
              onClick={() => window.confirm(t("confirmDelete")) && run(() => deleteCommentAction(commentId))}
            >
              <Trash2 aria-hidden />
              {t("delete")}
            </Button>
          )}
        </div>
      )}
      {message}
    </>
  );
}
