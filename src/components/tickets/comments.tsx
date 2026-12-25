import { getTranslations } from "next-intl/server";
import { FreshItem, FreshList } from "@/components/boards/fresh";
import { splitLinks } from "@/lib/links";
import { splitMentions } from "@/lib/mentions";
import type { listComments } from "@/server/tickets/comments";
import type { Mentionable } from "@/server/tickets/mentions";
import { CommentText, EditingNotice } from "./comment-actions";
import { CommentForm } from "./comment-form";
import { FileList } from "./file-list";

/** Whether this person may write here: not in an archived company, nor a User on a Closed ticket. */
export type Commenting = "staff" | "user" | "closed" | "archived";

type Props = {
  boardId: string;
  ticketId: string;
  comments: Awaited<ReturnType<typeof listComments>>;
  commenting: Commenting;
  when: (date: Date) => string;
  viewer: { id: string; admin: boolean };
  people: Mentionable[];
};

/** The text with its web addresses linked and its mentions marked. */
function Body({ text, names }: { text: string; names: string[] }) {
  return splitLinks(text).map((part, index) =>
    part.href ? (
      <a
        key={index}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="underline underline-offset-4"
      >
        {part.text}
      </a>
    ) : (
      splitMentions(part.text, names).map((piece, at) =>
        piece.mention ? (
          <mark key={`${index}-${at}`} className="rounded bg-sky-100 px-0.5 font-medium text-foreground dark:bg-sky-950">
            {piece.text}
          </mark>
        ) : (
          piece.text
        ),
      )
    ),
  );
}

export async function Comments(props: Props) {
  const { boardId, ticketId, comments, commenting, when, viewer, people } = props;
  const t = await getTranslations("Comments");
  const writes = commenting === "staff" || commenting === "user";

  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-medium">{t("heading")}</h3>
      <EditingNotice present={comments.map((comment) => comment.id)}>
      <FreshList
        items={comments.map((c) => ({
          id: c.id,
          version: JSON.stringify([c.body, c.editedAt, c.files]),
          mine: c.author.id === viewer.id,
        }))}
      >
      {comments.length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.map((comment) => (
            <FreshItem
              key={comment.id}
              id={comment.id}
              className={`flex flex-col gap-1 rounded-lg border p-3 ${comment.internal ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30" : ""}`}
            >
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{comment.author.name}</span>
                <time dateTime={comment.createdAt.toISOString()} className="text-muted-foreground">
                  {when(comment.createdAt)}
                </time>
                {comment.editedAt && <span className="text-muted-foreground">{t("edited")}</span>}
                {comment.internal && <span className="font-medium">{t("internal")}</span>}
              </div>
              <CommentText
                commentId={comment.id}
                body={comment.body}
                canEdit={writes && comment.author.id === viewer.id}
                canDelete={viewer.admin && commenting !== "archived"}
                hasFiles={comment.files.length > 0}
                mentioned={comment.mentions}
                people={comment.internal ? people.filter((person) => person.staff) : people}
              >
              {comment.body && (
                <p className="break-words whitespace-pre-wrap">
                  <Body text={comment.body} names={comment.mentions.map((person) => person.name)} />
                </p>
              )}
              </CommentText>
              {comment.files.length > 0 && <FileList files={comment.files} />}
            </FreshItem>
          ))}
        </ul>
      )}
      </FreshList>
      </EditingNotice>
      {commenting === "closed" && <p className="text-muted-foreground">{t("closed")}</p>}
      {/* Always here: what was typed stays if the ticket closes meanwhile, and sending says why not. */}
      <CommentForm
        key={ticketId}
        boardId={boardId}
        ticketId={ticketId}
        writes={writes}
        staff={commenting === "staff"}
        people={people}
      />
    </section>
  );
}
