import { requestUploadAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";

/** Sends each file to storage through a link of its own, and gives back what to attach. */
export async function uploadFiles(to: { boardId: string; ticketId?: string }, files: File[]) {
  const ids: string[] = [];
  for (const file of files) {
    const made = await requestUploadAction(to, { name: file.name, size: file.size });
    if (!made.ok) return { ok: false, code: made.code } as const;
    const { id, url, type } = made.data;
    const sent = await fetch(url, { method: "PUT", headers: { "Content-Type": type }, body: file });
    if (!sent.ok) return { ok: false, code: "UPLOAD_FAILED" } as const;
    ids.push(id);
  }
  return { ok: true, ids } as const;
}
