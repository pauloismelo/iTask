import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import type { getTicket, listTickets } from "@/server/tickets/service";
import { Assignee, GroupChoice, PriorityChoice, StatusChoice, TextEditor, ValueEditor } from "./controls";
import { PanelFrame } from "./panel-frame";
import { PRIORITY_COLOR, Tag } from "./tag";
import { ValueText } from "./value-text";

type Props = {
  table: Awaited<ReturnType<typeof listTickets>>;
  ticket: Awaited<ReturnType<typeof getTicket>>;
  path: string;
  canEdit: boolean;
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  );
}

export async function TicketPanel({ table, ticket, path, canEdit }: Props) {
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
      {canEdit && <TextEditor key={`title-${ticket.title}`} ticketId={id} field="title" value={ticket.title} />}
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
      </dl>
      {canEdit ? (
        <TextEditor
          key={`description-${ticket.description}`}
          ticketId={id}
          field="description"
          value={ticket.description}
        />
      ) : (
        <div className="flex flex-col gap-2">
          <h3 className="font-medium">{t("description")}</h3>
          <p className="break-words whitespace-pre-wrap">{ticket.description || t("noDescription")}</p>
        </div>
      )}
    </PanelFrame>
  );
}
