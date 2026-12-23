"use server";

import { asActor } from "@/server/actions";
import {
  createBoard,
  createFolder,
  deleteBoard,
  deleteFolder,
  type Direction,
  moveBoard,
  moveFolder,
  renameFolder,
  updateBoard,
} from "@/server/boards/service";

type BoardInput = { name: string; folderId: string | null };

export async function createFolderAction(workspaceId: string, input: { name: string }) {
  return asActor((actor) => createFolder(actor, String(workspaceId), input));
}

export async function renameFolderAction(id: string, input: { name: string }) {
  return asActor((actor) => renameFolder(actor, String(id), input));
}

export async function moveFolderAction(id: string, direction: Direction) {
  return asActor((actor) => moveFolder(actor, String(id), direction));
}

export async function deleteFolderAction(id: string) {
  return asActor((actor) => deleteFolder(actor, String(id)));
}

export async function createBoardAction(workspaceId: string, input: BoardInput) {
  return asActor((actor) => createBoard(actor, String(workspaceId), input));
}

export async function updateBoardAction(id: string, input: BoardInput) {
  return asActor((actor) => updateBoard(actor, String(id), input));
}

export async function moveBoardAction(id: string, direction: Direction) {
  return asActor((actor) => moveBoard(actor, String(id), direction));
}

export async function deleteBoardAction(id: string) {
  return asActor((actor) => deleteBoard(actor, String(id)));
}
