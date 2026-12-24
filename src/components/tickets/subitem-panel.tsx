import { getFormatter, getTranslations } from "next-intl/server";
import type { listComments, listMentionable } from "@/server/tickets/comments";
import type { listFiles } from "@/server/files/service";
import type { getTicket, listTickets } from "@/server/tickets/service";
import { type Commenting, Comments } from "./comments";
import { FilesSection } from "./files-section";
import { Assignee, PriorityChoice, StatusChoice, TextEditor } from "./controls";
import { DeleteButton } from "./delete-button";
import { PanelFrame } from "./panel-frame";
import { PanelLink } from "./panel-link";
import { Row } from "./panel-row";
import { PRIORITY_COLOR, Tag } from "./tag";

type Ticket = Awaited<ReturnType<typeof getTicket>>;

type Props = {
  table: Awaited<ReturnType<typeof listTickets>>;
  subitem: Ticket;
  parent: Ticket;
  comments: Awaited<ReturnType<typeof listComments>>;
  files: Awaited<ReturnType<typeof listFiles>>;
  commenting: Commenting;
  viewer: { id: string; admin: boolean };
  people: Awaited<ReturnType<typeof listMentionable>>;
  path: string;
  canEdit: boolean;
  /** Administrators only. */
  canDelete: boolean;
};

/** A subitem over its board: no description or custom values, only its state and its conversation. */
export async function SubitemPanel(props: Props) {
  const { table, subitem, parent, path, canEdit, canDelete } = props;
  const [t, priorities, format] = await Promise.all([
    getTranslations("Tickets"),
    getTranslations("Priorities"),
    getFormatter(),
  ]);
  const { id, number } = subitem;
  const status = table.statuses.find((s) => s.id === subitem.statusId)!;
  const when = (date: Date) =>
    format.dateTime(date, { dateStyle: "medium", timeStyle: "short", timeZone: table.board.timeZone });

  return (
    <PanelFrame back={path} title={`#${number} ${subitem.title}`}>
      <p>
        <span className="text-muted-foreground">{t("subitemOf")} </span>
        <PanelLink href={`${path}/t/${parent.id}`}>
          #{parent.number} {parent.title}
        </PanelLink>
      </p>
      {canEdit && <TextEditor key={`title-${subitem.title}`} ticketId={id} field="title" value={subitem.title} />}
      <dl className="flex flex-col gap-3">
        <Row label={t("status")}>
          {canEdit ? (
            <StatusChoice ticketId={id} label={t("status")} value={status.id} statuses={table.statuses} />
          ) : (
            <Tag color={status.color}>{status.name}</Tag>
          )}
        </Row>
        <Row label={t("priority")}>
          {canEdit ? (
            <PriorityChoice ticketId={id} label={t("priority")} value={subitem.priority} />
          ) : (
            <Tag color={PRIORITY_COLOR[subitem.priority]}>{priorities(subitem.priority)}</Tag>
          )}
        </Row>
        <Row label={t("assignee")}>
          <Assignee
            ticketId={id}
            label={t("assignee")}
            takeLabel={t("takeOf", { number })}
            assignee={subitem.assignee}
            people={canEdit && table.assignees.length ? table.assignees : undefined}
            canTake={canEdit}
          />
        </Row>
      </dl>
      <FilesSection files={props.files} canDelete={canDelete} />
      <Comments
        boardId={subitem.boardId}
        ticketId={id}
        comments={props.comments}
        commenting={props.commenting}
        viewer={props.viewer}
        people={props.people}
        when={when}
      />
      {canDelete && (
        <div className="border-t pt-4">
          <DeleteButton
            ticketId={id}
            number={number}
            subitem
            board={{ workspaceId: subitem.workspaceId, boardId: subitem.boardId }}
          />
        </div>
      )}
    </PanelFrame>
  );
}
