import { getTranslations } from "next-intl/server";
import { useId } from "react";
import { DeleteFileButton } from "./delete-file-button";
import { FileList } from "./file-list";

type Props = {
  files: { id: string; name: string; size: number }[];
  /** Administrators only. */
  canDelete: boolean;
};

/** Every file of the ticket the person can see, wherever it was attached. */
export async function FilesSection({ files, canDelete }: Props) {
  const t = await getTranslations("Files");
  return <Section heading={t("heading")} none={t("none")} files={files} canDelete={canDelete} />;
}

function Section({ heading, none, files, canDelete }: Props & { heading: string; none: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-base font-semibold">
        {heading}
      </h3>
      {files.length === 0 ? (
        <p className="text-muted-foreground">{none}</p>
      ) : (
        <FileList
          files={files}
          action={canDelete ? (file) => <DeleteFileButton fileId={file.id} name={file.name} /> : undefined}
        />
      )}
    </section>
  );
}
