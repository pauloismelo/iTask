import { requirePageActor } from "@/server/actor";

// The layout draws the board. Coming back from a ticket still has to find the person signed in.
export default async function BoardPage() {
  await requirePageActor();
  return null;
}
