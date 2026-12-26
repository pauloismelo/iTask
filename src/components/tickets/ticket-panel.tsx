import { getFormatter, getTranslations } from "next-intl/server";
import { FreshItem, FreshList } from "@/components/boards/fresh";
import type { listComments, listMentionable } from "@/server/tickets/comments";
import type { listFiles } from "@/server/files/service";
import type { getTicket, listTickets } from "@/server/tickets/service";
import { type Commenting, Comments } from "./comments";
import { FilesSection } from "./files-section";
import {
  AddSubitem,
  Assignee,
  GroupChoice,
  PriorityChoice,
  StatusChoice,
  TextEditor,
  TitleCell,
  ValueEditor,
} from "./controls";
import { DeleteButton } from "./delete-button";
import { PanelFrame } from "./panel-frame";
import { SlaRows } from "./sla-rows";
import { Row } from "./panel-row";
import { PRIORITY_COLOR, Tag } from "./tag";
import { ValueText } from "./value-text";

type Props = {
  table: Awaited<ReturnType<typeof listTickets>>;
  ticket: Awaited<ReturnType<typeof getTicket>>;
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

export async function TicketPanel(props: Props) {
  const { table, ticket, comments, commenting, path, canEdit, canDelete } = props;
  const [t, priorities, format] = await Promise.all([
    getTranslations("Tickets"),
    getTranslations("Priorities"),
    getFormatter(),
  ]);
  const { number, id } = ticket;
  const status = table.statuses.find((s) => s.id === ticket.statusId)!;
  const group = table.groups.find((g) => g.id === ticket.groupId);
  const when = (date: Date) =>
    format.dateTime(date, { dateStyle: "medium", timeStyle: "short", timeZone: table.board.timeZone });

  return (
    <PanelFrame back={path} title={`#${number} ${ticket.title}`}>
      {canEdit && <TextEditor ticketId={id} field="title" value={ticket.title} />}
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
            <PriorityChoice ticketId={id} label={t("priority")} value={ticket.priority} />
          ) : (
            <Tag color={PRIORITY_COLOR[ticket.priority]}>{priorities(ticket.priority)}</Tag>
          )}
        </Row>
        <Row label={t("group")}>
          {canEdit ? (
            <GroupChoice ticketId={id} label={t("group")} value={ticket.groupId} groups={table.groups} />
          ) : (
            group?.name
          )}
        </Row>
        <Row label={t("assignee")}>
          <Assignee
            ticketId={id}
            label={t("assignee")}
            takeLabel={t("takeOf", { number })}
            assignee={ticket.assignee}
            people={canEdit && table.assignees.length ? table.assignees : undefined}
            canTake={canEdit}
          />
        </Row>
        {table.columns.map((column) => (
          <Row key={column.id} label={column.name}>
            {canEdit ? (
              <ValueEditor
                boardId={ticket.boardId}
                ticketId={id}
                column={column}
                label={column.name}
                value={ticket.values[column.id]}
                people={table.people}
              />
            ) : (
              <ValueText type={column.type} value={ticket.values[column.id]} />
            )}
          </Row>
        ))}
        <Row label={t("requester")}>{ticket.requester.name}</Row>
        <Row label={t("created")}>{when(ticket.createdAt)}</Row>
        <Row label={t("updated")}>{when(ticket.updatedAt)}</Row>
        {/* Given to the staff alone. */}
        {ticket.sla && <SlaRows sla={ticket.sla} timeZone={table.board.timeZone} />}
      </dl>
      {canEdit ? (
        <TextEditor ticketId={id} field="description" value={ticket.description} />
      ) : (
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-semibold">{t("description")}</h3>
          <p className="break-words whitespace-pre-wrap">{ticket.description || t("noDescription")}</p>
        </div>
      )}
      <section className="flex flex-col gap-3">
        <h3 className="text-base font-semibold">{t("subitems")}</h3>
        <FreshList items={ticket.subitems.map((item) => ({ id: item.id, version: JSON.stringify(item) }))}>
          {ticket.subitems.length === 0 ? (
            <p className="text-muted-foreground">{t("noSubitems")}</p>
          ) : (
            <ul className="surface flex flex-col divide-y">
              {ticket.subitems.map((item) => {
                const itemStatus = table.statuses.find((s) => s.id === item.statusId)!;
                return (
                  <FreshItem key={item.id} id={item.id} className="flex flex-col gap-2 p-3">
                    <div className="flex gap-2 break-words">
                      <span className="text-muted-foreground">#{item.number}</span>
                      <div className="min-w-0 flex-1">
                        <TitleCell
                          ticketId={item.id}
                          number={item.number}
                          title={item.title}
                          href={`${path}/t/${item.id}`}
                          keepQuery
                          canEdit={canEdit}
                        />
                      </div>
                      {canDelete && <DeleteButton ticketId={item.id} number={item.number} />}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {canEdit ? (
                        <>
                          <StatusChoice
                            ticketId={item.id}
                            label={t("statusOf", { number: item.number })}
                            value={itemStatus.id}
                            statuses={table.statuses}
                          />
                          <PriorityChoice
                            ticketId={item.id}
                            label={t("priorityOf", { number: item.number })}
                            value={item.priority}
                          />
                        </>
                      ) : (
                        <>
                          <Tag color={itemStatus.color}>{itemStatus.name}</Tag>
                          <Tag color={PRIORITY_COLOR[item.priority]}>{priorities(item.priority)}</Tag>
                        </>
                      )}
                      <Assignee
                        ticketId={item.id}
                        label={t("assigneeOf", { number: item.number })}
                        takeLabel={t("takeOf", { number: item.number })}
                        assignee={item.assignee}
                        people={canEdit && table.assignees.length ? table.assignees : undefined}
                        canTake={canEdit}
                      />
                    </div>
                  </FreshItem>
                );
              })}
            </ul>
          )}
        </FreshList>
        {canEdit && <AddSubitem parentId={id} />}
      </section>
      <FilesSection files={props.files} canDelete={canDelete} />
      <Comments
        boardId={ticket.boardId}
        ticketId={id}
        comments={comments}
        commenting={commenting}
        viewer={props.viewer}
        people={props.people}
        when={when}
      />
      {canDelete && (
        <div className="border-t pt-4">
          <DeleteButton
            ticketId={id}
            number={number}
            board={{ workspaceId: ticket.workspaceId, boardId: ticket.boardId }}
          />
        </div>
      )}
    </PanelFrame>
  );
}
