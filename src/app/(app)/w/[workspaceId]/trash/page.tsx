import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { TrashList } from "@/components/trash/trash-list";
import { requirePageAdmin } from "@/server/actor";
import { listTrash } from "@/server/boards/trash";
import { AccessDeniedError } from "@/server/errors";
import { getCompany } from "@/server/workspaces/service";

// No Suspense around the checks: nothing may be streamed before them, or a refusal would answer 200.
export default async function TrashPage({ params }: PageProps<"/w/[workspaceId]/trash">) {
  const actor = await requirePageAdmin();
  const { workspaceId } = await params;
  const company = await getCompany(actor, workspaceId).catch((error: unknown) => {
    if (error instanceof AccessDeniedError) notFound();
    throw error;
  });
  const { timeZone, boards, groups, tickets, comments, files } = await listTrash(actor, company.id);
  const t = await getTranslations("Trash");
  const format = await getFormatter();
  const deleted = (date: Date | null) =>
    t("deletedOn", { date: format.dateTime(date!, { dateStyle: "medium", timeZone }) });

  const sections = [
    {
      kind: "board" as const,
      items: boards.map((board) => ({ id: board.id, name: board.name, note: deleted(board.deletedAt) })),
    },
    {
      kind: "group" as const,
      items: groups.map((group) => ({
        id: group.id,
        name: group.name,
        note: `${group.board.name} · ${deleted(group.deletedAt)}`,
      })),
    },
    {
      kind: "ticket" as const,
      items: tickets.map((ticket) => ({
        id: ticket.id,
        name: `#${ticket.number} ${ticket.title}`,
        note: [ticket.board.name, ticket.parentId && t("subitem"), deleted(ticket.deletedAt)]
          .filter(Boolean)
          .join(" · "),
      })),
    },
    {
      kind: "comment" as const,
      items: comments.map((comment) => ({
        id: comment.id,
        // Enough of the text to know which one it is.
        name: comment.body.length > 80 ? `${comment.body.slice(0, 80)}…` : comment.body || t("filesOnly"),
        note: [
          `#${comment.ticket.number}`,
          comment.author.name,
          comment.internal && t("internal"),
          deleted(comment.deletedAt),
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    },
    {
      kind: "file" as const,
      items: files.map((file) => ({
        id: file.id,
        name: file.name,
        note: [`#${file.ticket!.number}`, file.uploader.name, deleted(file.deletedAt)].join(" · "),
      })),
    },
  ];

  return (
    <>
      <Link href={`/w/${company.id}`} className="text-sm underline underline-offset-4">
        {t("back", { company: company.name })}
      </Link>
      <h1 className="text-2xl font-semibold break-words">{t("title", { company: company.name })}</h1>
      {company.archived && <p className="text-sm text-muted-foreground">{t("readOnly")}</p>}
      <TrashList sections={sections} canRestore={!company.archived} />
    </>
  );
}
