import { getTranslations } from "next-intl/server";
import { useId } from "react";
import { FileList } from "./file-list";

type Props = { files: { id: string; name: string; size: number }[] };

/** Every file of the ticket the person can see, wherever it was attached. */
export async function FilesSection({ files }: Props) {
  const t = await getTranslations("Files");
  return <Section heading={t("heading")} none={t("none")} files={files} />;
}

function Section({ heading, none, files }: Props & { heading: string; none: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="font-medium">
        {heading}
      </h3>
      {files.length === 0 ? <p className="text-muted-foreground">{none}</p> : <FileList files={files} />}
    </section>
  );
}
