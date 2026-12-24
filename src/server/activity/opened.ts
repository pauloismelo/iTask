import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import type { Actor } from "../db";
import { type Opened, recordOpened } from "./service";

/**
 * Call from a page once it has the data. After every change the server draws the page again, for a
 * request that carries `next-action`: that opens nothing.
 */
export async function noteOpened(actor: Actor, action: "board.viewed" | "ticket.viewed", opened: Opened) {
  if ((await headers()).has("next-action")) return;
  after(() => recordOpened(actor, action, opened));
}
