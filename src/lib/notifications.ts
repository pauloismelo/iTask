/** What a person is told, as the screen needs it. */
export type NotificationItem = {
  id: string;
  kind: "STATUS" | "NEW_TICKET" | "COMMENT" | "ASSIGNED" | "MENTION" | "SLA_RISK" | "SLA_BREACH";
  /** Which SLA clock an alert is about: "response" or "resolution". */
  clock: string | null;
  actor: string | null;
  status: string | null;
  number: number;
  title: string;
  company: string;
  timeZone: string;
  href: string;
  createdAt: number;
  read: boolean;
};

export const RECENT = 20;
export const PAGE = 50;
/** Above this the bell says "99+". */
export const MOST = 99;
