"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { extensionOf, FILE_MAX_BYTES, FILE_TYPES, fileSize, FILES_MAX } from "@/lib/file";

export const ACCEPT = Object.keys(FILE_TYPES)
  .map((extension) => `.${extension}`)
  .join(",");

/** Chooses the files to send with a form. The server checks everything again. */
export function FilePicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const t = useTranslations("Files");
  const [error, setError] = useState<string>();
  const id = useId();

  function add(chosen: File[]) {
    const wrongType = chosen.find((file) => !extensionOf(file.name));
    const wrongSize = chosen.find((file) => file.size === 0 || file.size > FILE_MAX_BYTES);
    const fine = chosen.filter((file) => file !== wrongType && extensionOf(file.name));
    const kept = [...files, ...fine.filter((file) => file.size > 0 && file.size <= FILE_MAX_BYTES)];
    if (wrongType) setError(t("wrongType", { name: wrongType.name }));
    else if (wrongSize) setError(t("wrongSize", { name: wrongSize.name }));
    else if (kept.length > FILES_MAX) setError(t("tooMany", { max: FILES_MAX }));
    else setError(undefined);
    onChange(kept.slice(0, FILES_MAX));
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{t("attach")}</Label>
      <input
        id={id}
        type="file"
        multiple
        accept={ACCEPT}
        onChange={(event) => {
          add([...(event.target.files ?? [])]);
          // So the same file can be chosen again after being removed.
          event.target.value = "";
        }}
        className="max-w-full text-sm file:mr-2 file:rounded-lg file:border file:border-input file:bg-background file:px-2 file:py-1"
      />
      {files.length > 0 && (
        <ul className="flex flex-col gap-1">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center gap-2">
              <span className="min-w-0 break-all">{file.name}</span>
              <span className="shrink-0 text-muted-foreground">{fileSize(file.size)}</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={t("removeNamed", { name: file.name })}
                onClick={() => onChange(files.filter((_, at) => at !== index))}
              >
                {t("remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
