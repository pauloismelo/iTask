"use server";

import { asActor } from "@/server/actions";
import { deactivatePerson, reactivatePerson, updatePerson } from "@/server/people/service";

export async function updatePersonAction(id: string, input: { role: string; workspaceIds: string[] }) {
  return asActor((actor) => updatePerson(actor, String(id), input));
}

export async function deactivatePersonAction(id: string) {
  return asActor((actor) => deactivatePerson(actor, String(id)));
}

export async function reactivatePersonAction(id: string) {
  return asActor((actor) => reactivatePerson(actor, String(id)));
}
