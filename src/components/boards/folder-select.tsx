"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Label } from "@/components/ui/label";

export type FolderOption = { id: string; name: string };

export function FolderSelect({ folders, value }: { folders: FolderOption[]; value?: string | null }) {
  const t = useTranslations("Boards");
  const id = useId();

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{t("folder")}</Label>
      <select
        id={id}
        name="folderId"
        defaultValue={value ?? ""}
        className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
      >
        <option value="">{t("noFolder")}</option>
        {folders.map((folder) => (
          <option key={folder.id} value={folder.id}>
            {folder.name}
          </option>
        ))}
      </select>
    </div>
  );
}
