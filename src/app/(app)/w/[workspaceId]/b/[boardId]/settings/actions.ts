"use server";

import { asActor } from "@/server/actions";
import {
  createGroup,
  createStatus,
  deleteGroup,
  deleteStatus,
  moveGroup,
  moveStatus,
  updateGroup,
  updateStatus,
} from "@/server/boards/settings";
import type { Direction } from "@/server/boards/shared";

type GroupInput = { name: string; color: string };
type StatusInput = GroupInput & { meaning: string };
const target = (id?: string) => (id ? String(id) : undefined);

export async function createGroupAction(boardId: string, input: GroupInput) {
  return asActor((actor) => createGroup(actor, String(boardId), input));
}

export async function updateGroupAction(id: string, input: GroupInput) {
  return asActor((actor) => updateGroup(actor, String(id), input));
}

export async function moveGroupAction(id: string, direction: Direction) {
  return asActor((actor) => moveGroup(actor, String(id), direction));
}

export async function deleteGroupAction(id: string, targetId?: string) {
  return asActor((actor) => deleteGroup(actor, String(id), target(targetId)));
}

export async function createStatusAction(boardId: string, input: StatusInput) {
  return asActor((actor) => createStatus(actor, String(boardId), input));
}

export async function updateStatusAction(id: string, input: StatusInput) {
  return asActor((actor) => updateStatus(actor, String(id), input));
}

export async function moveStatusAction(id: string, direction: Direction) {
  return asActor((actor) => moveStatus(actor, String(id), direction));
}

export async function deleteStatusAction(id: string, replacementId?: string) {
  return asActor((actor) => deleteStatus(actor, String(id), target(replacementId)));
}
