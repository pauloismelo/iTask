import { getTranslations } from "next-intl/server";
import { splitLinks } from "@/lib/links";
import type { listComments } from "@/server/tickets/comments";
import { CommentForm } from "./comment-form";

/** Whether this person may write here: not in an archived company, nor a User on a Closed ticket. */
export type Commenting = "staff" | "user" | "closed" | "archived";

type Props = {
  ticketId: string;
  comments: Awaited<ReturnType<typeof listComments>>;
  commenting: Commenting;
  when: (date: Date) => string;
};

export async function Comments({ ticketId, comments, commenting, when }: Props) {
  const t = await getTranslations("Comments");

  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-medium">{t("heading")}</h3>
      {comments.length === 0 ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.map((comment) => (
            <li
              key={comment.id}
              className={`flex flex-col gap-1 rounded-lg border p-3 ${comment.internal ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30" : ""}`}
            >
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{comment.author.name}</span>
                <time dateTime={comment.createdAt.toISOString()} className="text-muted-foreground">
                  {when(comment.createdAt)}
                </time>
                {comment.internal && <span className="font-medium">{t("internal")}</span>}
              </div>
              <p className="break-words whitespace-pre-wrap">
                {splitLinks(comment.body).map((part, index) =>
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
                    part.text
                  ),
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      {commenting === "closed" && <p className="text-muted-foreground">{t("closed")}</p>}
      {(commenting === "staff" || commenting === "user") && (
        <CommentForm key={ticketId} ticketId={ticketId} staff={commenting === "staff"} />
      )}
    </section>
  );
}
