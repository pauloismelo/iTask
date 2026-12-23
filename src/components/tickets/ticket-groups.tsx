import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import type { BoardColor } from "@/lib/board-colors";
import type { listTickets } from "@/server/tickets/service";
import { Assignee, PriorityChoice, StatusChoice, TitleCell } from "./controls";
import { PRIORITY_COLOR, Tag } from "./tag";

type Table = Awaited<ReturnType<typeof listTickets>>;

const BAR: Record<BoardColor, string> = {
  slate: "border-l-slate-500",
  gray: "border-l-gray-400",
  blue: "border-l-blue-500",
  green: "border-l-green-600",
  amber: "border-l-amber-500",
  red: "border-l-red-500",
  purple: "border-l-purple-500",
  pink: "border-l-pink-500",
};

/**
 * One table for each group. Below the large breakpoint every row becomes a card, so the roles are
 * spelled out: changing the display would otherwise take the table away from screen readers.
 */
type Props = { table: Table; path: string; canEdit: boolean };

export async function TicketGroups({ table, path, canEdit }: Props) {
  const [t, priorities, format] = await Promise.all([
    getTranslations("Tickets"),
    getTranslations("Priorities"),
    getFormatter(),
  ]);
  const statuses = new Map(table.statuses.map((status) => [status.id, status]));
  const columns = [
    ["number", "lg:w-14"],
    ["title", ""],
    ["status", "lg:w-44"],
    ["priority", "lg:w-32"],
    ["assignee", "lg:w-40"],
    ["requester", "lg:w-28"],
    ["created", "lg:w-28"],
  ] as const;

  // On a card the column's name sits beside the value; in the table the heading says it.
  const cell = (column: (typeof columns)[number][0], value: ReactNode) => (
    <td role="cell" className="flex gap-2 py-0.5 break-words lg:table-cell lg:p-2 lg:align-baseline">
      <span className="w-24 shrink-0 text-muted-foreground lg:hidden">{t(column)}</span>
      <span className="min-w-0 flex-1">{value}</span>
    </td>
  );

  return (
    <div className="flex flex-col gap-4">
      {table.groups.map((group) => (
        <details key={group.id} open className={`rounded-lg border border-l-4 ${BAR[group.color as BoardColor]}`}>
          <summary className="cursor-pointer p-3">
            <h2 className="inline font-medium break-words">{group.name}</h2>
            <span className="ml-2 text-sm text-muted-foreground">{t("count", { count: group.tickets.length })}</span>
          </summary>
          {/* The region is focusable, so columns that do not fit can be reached by keyboard. */}
          {group.tickets.length === 0 ? (
            <p className="border-t p-3 text-sm text-muted-foreground">{t("emptyGroup")}</p>
          ) : (
            <div
              role="region"
              aria-label={t("scroll", { group: group.name })}
              tabIndex={0}
              className="lg:overflow-x-auto"
            >
              <table
                role="table"
                aria-label={group.name}
                className="block w-full text-sm lg:table lg:min-w-[62rem] lg:table-fixed"
              >
                <thead role="rowgroup" className="sr-only lg:not-sr-only lg:table-header-group">
                  <tr role="row" className="border-t text-left text-muted-foreground">
                    {columns.map(([column, width]) => (
                      <th key={column} role="columnheader" scope="col" className={`p-2 font-normal ${width}`}>
                        {t(column)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block lg:table-row-group">
                  {group.tickets.map((ticket) => {
                    const status = statuses.get(ticket.statusId)!;
                    return (
                      <tr key={ticket.id} role="row" className="block border-t p-3 lg:table-row lg:p-0">
                        {cell("number", `#${ticket.number}`)}
                        {cell(
                          "title",
                          <TitleCell
                            ticketId={ticket.id}
                            number={ticket.number}
                            title={ticket.title}
                            href={`${path}/t/${ticket.id}`}
                            canEdit={canEdit}
                          />,
                        )}
                        {cell(
                          "status",
                          canEdit ? (
                            <StatusChoice
                              ticketId={ticket.id}
                              label={t("statusOf", { number: ticket.number })}
                              value={status.id}
                              statuses={table.statuses}
                            />
                          ) : (
                            <Tag color={status.color}>{status.name}</Tag>
                          ),
                        )}
                        {cell(
                          "priority",
                          canEdit ? (
                            <PriorityChoice
                              ticketId={ticket.id}
                              label={t("priorityOf", { number: ticket.number })}
                              value={ticket.priority}
                            />
                          ) : (
                            <Tag color={PRIORITY_COLOR[ticket.priority]}>{priorities(ticket.priority)}</Tag>
                          ),
                        )}
                        {cell(
                          "assignee",
                          <Assignee
                            ticketId={ticket.id}
                            label={t("assigneeOf", { number: ticket.number })}
                            takeLabel={t("takeOf", { number: ticket.number })}
                            assignee={ticket.assignee}
                            people={canEdit && table.assignees.length ? table.assignees : undefined}
                            canTake={canEdit}
                          />,
                        )}
                        {cell("requester", ticket.requester.name)}
                        {cell(
                          "created",
                          format.dateTime(ticket.createdAt, { dateStyle: "medium", timeZone: table.board.timeZone }),
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </details>
      ))}
    </div>
  );
}
