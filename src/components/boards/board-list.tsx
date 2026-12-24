"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  deleteBoardAction,
  deleteFolderAction,
  moveBoardAction,
  moveFolderAction,
  renameFolderAction,
  updateBoardAction,
} from "@/app/(app)/w/[workspaceId]/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { Field } from "@/components/auth/field";
import { LinkPending } from "@/components/shell/link-pending";
import { type FolderOption, FolderSelect } from "./folder-select";
import { ItemControls } from "./item-controls";

type Board = { id: string; name: string; folderId: string | null };
type Props = { workspaceId: string; folders: FolderOption[]; boards: Board[]; isAdmin: boolean; canManage: boolean };

export function BoardList({ workspaceId, folders, boards, isAdmin, canManage }: Props) {
  const t = useTranslations("Boards");
  const settings = useTranslations("Settings");
  const errors = useTranslations("BoardErrors");

  function boardRow(board: Board) {
    // Administrators keep the link in an archived company, where the settings are read-only.
    const title = (
      <p className="text-sm font-medium">
        <Link href={`/w/${workspaceId}/b/${board.id}`} className="underline-offset-4 hover:underline">
          {board.name}
          <LinkPending />
        </Link>
        {isAdmin && (
          <Link
            href={`/w/${workspaceId}/b/${board.id}/settings`}
            aria-label={`${settings("link")}: ${board.name}`}
            className="ml-3 font-normal underline underline-offset-4"
          >
            {settings("link")}
          </Link>
        )}
      </p>
    );
    if (!canManage) return title;
    return (
      <ItemControls
        title={title}
        confirmDelete={t("confirmDeleteBoard", { name: board.name })}
        move={(direction) => moveBoardAction(board.id, direction)}
        remove={() => deleteBoardAction(board.id)}
        editor={(done) => (
          <AuthForm
            submitLabel={t("save")}
            pendingLabel={t("saving")}
            onSubmit={async (field) => {
              const input = { name: field("name"), folderId: field("folderId") || null };
              const result = await updateBoardAction(board.id, input).catch(() => undefined);
              if (!result) return errors("UNAVAILABLE");
              if (!result.ok) return errors(result.code);
              done();
            }}
          >
            <Field name="name" autoComplete="off" maxLength={100} label={t("boardName")} defaultValue={board.name} />
            <FolderSelect folders={folders} value={board.folderId} />
          </AuthForm>
        )}
      />
    );
  }

  function boardsOf(folderId: string | null, emptyText: string) {
    const inside = boards.filter((board) => board.folderId === folderId);
    if (inside.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
    return (
      <ul className="flex flex-col divide-y rounded-lg border">
        {inside.map((board) => (
          <li key={board.id} className="p-3">
            {boardRow(board)}
          </li>
        ))}
      </ul>
    );
  }

  if (folders.length === 0) return boardsOf(null, t("empty"));
  const loose = boards.some((board) => board.folderId === null);

  return (
    <div className="flex flex-col gap-6">
      {folders.map((folder) => {
        const heading = <h2 className="text-lg font-medium">{folder.name}</h2>;
        return (
          <section key={folder.id} className="flex flex-col gap-2">
            {canManage ? (
              <ItemControls
                title={heading}
                confirmDelete={t("confirmDeleteFolder", { name: folder.name })}
                move={(direction) => moveFolderAction(folder.id, direction)}
                remove={() => deleteFolderAction(folder.id)}
                editor={(done) => (
                  <AuthForm
                    submitLabel={t("save")}
                    pendingLabel={t("saving")}
                    onSubmit={async (field) => {
                      const result = await renameFolderAction(folder.id, { name: field("name") }).catch(
                        () => undefined,
                      );
                      if (!result) return errors("UNAVAILABLE");
                      if (!result.ok) return errors(result.code);
                      done();
                    }}
                  >
                    <Field
                      name="name"
                      autoComplete="off"
                      maxLength={100}
                      label={t("folderName")}
                      defaultValue={folder.name}
                    />
                  </AuthForm>
                )}
              />
            ) : (
              heading
            )}
            {boardsOf(folder.id, t("emptyFolder"))}
          </section>
        );
      })}
      {loose && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-medium">{t("noFolder")}</h2>
          {boardsOf(null, t("empty"))}
        </section>
      )}
    </div>
  );
}
