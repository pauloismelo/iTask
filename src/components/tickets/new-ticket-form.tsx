"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { createTicketAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { Field } from "@/components/auth/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DESCRIPTION_MAX, PRIORITIES, TITLE_MAX } from "@/lib/ticket";
import { FilePicker } from "./file-picker";
import { uploadFiles } from "./upload";

/** `groups` is given to Technicals and Administrators only. */
export function NewTicketForm({ boardId, groups }: { boardId: string; groups?: { id: string; name: string }[] }) {
  const t = useTranslations("Tickets");
  const priorities = useTranslations("Priorities");
  const errors = useTranslations("TicketErrors");
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const descriptionId = useId();
  const priorityId = useId();
  const groupId = useId();

  return (
    <div className="flex flex-col items-start gap-3">
      <Button variant={open ? "outline" : "default"} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <X aria-hidden /> : <Plus aria-hidden />}
        {open ? t("cancel") : t("newTicket")}
      </Button>
      {open && (
        <div className="surface w-full max-w-xl p-4">
          <AuthForm
            submitLabel={t("create")}
            pendingLabel={t("saving")}
            onSubmit={async (field) => {
              const input = {
                title: field("title"),
                description: field("description"),
                priority: field("priority"),
                groupId: field("groupId") || undefined,
              };
              const send = async () => {
                const sent = await uploadFiles({ boardId }, files);
                if (!sent.ok) return sent;
                return createTicketAction(boardId, { ...input, files: sent.ids });
              };
              const result = await send().catch(() => undefined);
              if (!result) return errors("UNAVAILABLE");
              if (!result.ok) return errors(result.code);
              setFiles([]);
              setOpen(false);
            }}
          >
            <Field name="title" autoComplete="off" maxLength={TITLE_MAX} label={t("title")} />
            <div className="flex flex-col gap-2">
              <Label htmlFor={descriptionId}>{t("description")}</Label>
              <textarea
                id={descriptionId}
                name="description"
                rows={4}
                maxLength={DESCRIPTION_MAX}
                className="control py-2"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={priorityId}>{t("priority")}</Label>
              <select id={priorityId} name="priority" defaultValue="MEDIUM" className="control h-9">
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priorities(priority)}
                  </option>
                ))}
              </select>
            </div>
            {groups && (
              <div className="flex flex-col gap-2">
                <Label htmlFor={groupId}>{t("group")}</Label>
                <select id={groupId} name="groupId" className="control h-9">
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <FilePicker files={files} onChange={setFiles} />
          </AuthForm>
        </div>
      )}
    </div>
  );
}
