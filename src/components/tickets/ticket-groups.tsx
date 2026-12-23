import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { type BoardColor, SWATCH } from "@/lib/board-colors";
import type { listTickets } from "@/server/tickets/service";

type Table = Awaited<ReturnType<typeof listTickets>>;

const PRIORITY_COLOR = { CRITICAL: "red", HIGH: "amber", MEDIUM: "blue", LOW: "slate" } as const;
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

// Color never carries the meaning alone: the name is beside it.
function Tag({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${SWATCH[color as BoardColor]}`} />
      {children}
    </span>
  );
}

/**
 * One table for each group. Below the large breakpoint every row becomes a card, so the roles are
 * spelled out: changing the display would otherwise take the table away from screen readers.
 */
export async function TicketGroups({ table }: { table: Table }) {
  const [t, priorities, format] = await Promise.all([
    getTranslations("Tickets"),
    getTranslations("Priorities"),
    getFormatter(),
  ]);
  const statuses = new Map(table.statuses.map((status) => [status.id, status]));
  const columns = [
    ["number", "lg:w-16"],
    ["title", ""],
    ["status", "lg:w-40"],
    ["priority", "lg:w-28"],
    ["assignee", "lg:w-36"],
    ["requester", "lg:w-36"],
    ["created", "lg:w-28"],
  ] as const;

  // On a card the column's name sits beside the value; in the table the heading says it.
  const cell = (column: (typeof columns)[number][0], value: ReactNode) => (
    <td role="cell" className="flex gap-2 py-0.5 break-words lg:table-cell lg:p-2 lg:align-top">
      <span className="w-24 shrink-0 text-muted-foreground lg:hidden">{t(column)}</span>
      <span className="min-w-0">{value}</span>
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
                className="block w-full text-sm lg:table lg:min-w-[60rem] lg:table-fixed"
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
                        {cell("title", <span className="font-medium">{ticket.title}</span>)}
                        {cell("status", <Tag color={status.color}>{status.name}</Tag>)}
                        {cell(
                          "priority",
                          <Tag color={PRIORITY_COLOR[ticket.priority]}>{priorities(ticket.priority)}</Tag>,
                        )}
                        {cell("assignee", ticket.assignee?.name ?? t("unassigned"))}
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
