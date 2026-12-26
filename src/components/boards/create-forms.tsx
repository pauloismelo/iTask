"use client";

import { useTranslations } from "next-intl";
import { createBoardAction, createFolderAction } from "@/app/(app)/w/[workspaceId]/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { Field } from "@/components/auth/field";
import { type FolderOption, FolderSelect } from "./folder-select";

export function CreateForms({ workspaceId, folders }: { workspaceId: string; folders: FolderOption[] }) {
  const t = useTranslations("Boards");
  const errors = useTranslations("BoardErrors");

  return (
    <div className="grid max-w-2xl items-start gap-4 md:grid-cols-2">
      <section className="surface flex flex-col gap-3 p-4">
        <h2 className="text-base font-semibold">{t("newBoard")}</h2>
        <AuthForm
          submitLabel={t("createBoard")}
          pendingLabel={t("saving")}
          onSubmit={async (field, form) => {
            const input = { name: field("name"), folderId: field("folderId") || null };
            const result = await createBoardAction(workspaceId, input).catch(() => undefined);
            if (!result) return errors("UNAVAILABLE");
            if (!result.ok) return errors(result.code);
            form.reset();
          }}
        >
          <Field name="name" autoComplete="off" maxLength={100} label={t("boardName")} />
          <FolderSelect folders={folders} />
        </AuthForm>
      </section>
      <section className="surface flex flex-col gap-3 p-4">
        <h2 className="text-base font-semibold">{t("newFolder")}</h2>
        <AuthForm
          submitLabel={t("createFolder")}
          pendingLabel={t("saving")}
          onSubmit={async (field, form) => {
            const result = await createFolderAction(workspaceId, { name: field("name") }).catch(() => undefined);
            if (!result) return errors("UNAVAILABLE");
            if (!result.ok) return errors(result.code);
            form.reset();
          }}
        >
          <Field name="name" autoComplete="off" maxLength={100} label={t("folderName")} />
        </AuthForm>
      </section>
    </div>
  );
}
