import type { ReactNode } from "react";
import type { StoredFile } from "@/lib/column";
import { fileSize } from "@/lib/file";

/** Links to download. A plain link, so nothing is asked for until it is clicked. */
export function FileList({ files, action }: { files: StoredFile[]; action?: (file: StoredFile) => ReactNode }) {
  return (
    <ul className="flex flex-col gap-1">
      {files.map((file) => (
        <li key={file.id} className="flex items-baseline gap-2">
          <a href={`/api/files/${file.id}`} className="min-w-0 break-all underline underline-offset-4">
            {file.name}
          </a>
          <span className="shrink-0 text-muted-foreground">{fileSize(file.size)}</span>
          {action?.(file)}
        </li>
      ))}
    </ul>
  );
}
