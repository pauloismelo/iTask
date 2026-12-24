"use client";

import { useTranslations } from "next-intl";
import {
  createColumnAction,
  createGroupAction,
  createStatusAction,
  deleteColumnAction,
  deleteGroupAction,
  deleteStatusAction,
  moveColumnAction,
  moveGroupAction,
  moveStatusAction,
  updateColumnAction,
  updateGroupAction,
  updateStatusAction,
} from "@/app/(app)/w/[workspaceId]/b/[boardId]/settings/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { type BoardColor, type Meaning, SWATCH } from "@/lib/board-colors";
import type { ColumnType } from "@/lib/column";
import { ItemControls } from "./item-controls";
import { ColumnFields, SettingsFields } from "./settings-fields";

type Group = { id: string; name: string; color: string; inUse: number };
type Status = Group & { meaning: Meaning };
type Column = { id: string; name: string; type: ColumnType };
type Props = { boardId: string; groups: Group[]; statuses: Status[]; columns: Column[]; canManage: boolean };

export function SettingsLists({ boardId, groups, statuses, columns, canManage }: Props) {
  const types = useTranslations("ColumnTypes");
  const t = useTranslations("Settings");
  const meanings = useTranslations("Meanings");
  const errors = useTranslations("BoardErrors");
  const boards = useTranslations("Boards");

  const title = (item: Group, note: string) => (
    <div className="flex items-center gap-2 text-sm">
      <span aria-hidden className={`size-3 shrink-0 rounded-full ${SWATCH[item.color as BoardColor]}`} />
      <div className="min-w-0">
        <p className="font-medium break-words">{item.name}</p>
        {note && <p className="text-muted-foreground">{note}</p>}
      </div>
    </div>
  );
  const notes = (...parts: (string | false)[]) => parts.filter(Boolean).join(" · ");
  const uses = (item: Group) => item.inUse > 0 && t("inUse", { count: item.inUse });

  /** Sends the form and turns a failure into its message. */
  const submit = async (send: () => Promise<{ ok: true } | { ok: false; code: Parameters<typeof errors>[0] }>) => {
    const result = await send().catch(() => undefined);
    if (!result) return errors("UNAVAILABLE");
    if (!result.ok) return errors(result.code);
  };

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("groups")}</h2>
        <ul className="flex flex-col divide-y rounded-lg border">
          {groups.map((group, index) => {
            const heading = title(group, notes(index === 0 && t("intake"), uses(group)));
            return (
              <li key={group.id} className="p-3">
                {canManage ? (
                  <ItemControls
                    title={heading}
                    confirmDelete={t("confirmDeleteGroup", { name: group.name })}
                    move={(direction) => moveGroupAction(group.id, direction)}
                    remove={(targetId) => deleteGroupAction(group.id, targetId)}
                    replacement={
                      group.inUse > 0 && groups.length > 1
                        ? { label: t("moveTicketsTo"), options: groups.filter((g) => g.id !== group.id) }
                        : undefined
                    }
                    editor={(done) => (
                      <AuthForm
                        submitLabel={boards("save")}
                        pendingLabel={boards("saving")}
                        onSubmit={async (field) => {
                          const input = { name: field("name"), color: field("color") };
                          const failure = await submit(() => updateGroupAction(group.id, input));
                          if (failure) return failure;
                          done();
                        }}
                      >
                        <SettingsFields kind="group" values={group} />
                      </AuthForm>
                    )}
                  />
                ) : (
                  heading
                )}
              </li>
            );
          })}
        </ul>
        {canManage && (
          <div className="flex max-w-sm flex-col gap-3">
            <h3 className="font-medium">{t("newGroup")}</h3>
            <AuthForm
              submitLabel={t("addGroup")}
              pendingLabel={boards("saving")}
              onSubmit={async (field, form) => {
                const input = { name: field("name"), color: field("color") };
                const failure = await submit(() => createGroupAction(boardId, input));
                if (failure) return failure;
                form.reset();
              }}
            >
              <SettingsFields kind="group" />
            </AuthForm>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("statuses")}</h2>
        <ul className="flex flex-col divide-y rounded-lg border">
          {statuses.map((status) => {
            const heading = title(status, notes(meanings(status.meaning), uses(status)));
            return (
              <li key={status.id} className="p-3">
                {canManage ? (
                  <ItemControls
                    title={heading}
                    confirmDelete={t("confirmDeleteStatus", { name: status.name })}
                    move={(direction) => moveStatusAction(status.id, direction)}
                    remove={(targetId) => deleteStatusAction(status.id, targetId)}
                    replacement={
                      status.inUse > 0
                        ? { label: t("replaceWith"), options: statuses.filter((s) => s.id !== status.id) }
                        : undefined
                    }
                    editor={(done) => (
                      <AuthForm
                        submitLabel={boards("save")}
                        pendingLabel={boards("saving")}
                        onSubmit={async (field) => {
                          const input = { name: field("name"), color: field("color"), meaning: field("meaning") };
                          const failure = await submit(() => updateStatusAction(status.id, input));
                          if (failure) return failure;
                          done();
                        }}
                      >
                        <SettingsFields kind="status" values={status} />
                      </AuthForm>
                    )}
                  />
                ) : (
                  heading
                )}
              </li>
            );
          })}
        </ul>
        {canManage && (
          <div className="flex max-w-sm flex-col gap-3">
            <h3 className="font-medium">{t("newStatus")}</h3>
            <AuthForm
              submitLabel={t("addStatus")}
              pendingLabel={boards("saving")}
              onSubmit={async (field, form) => {
                const input = { name: field("name"), color: field("color"), meaning: field("meaning") };
                const failure = await submit(() => createStatusAction(boardId, input));
                if (failure) return failure;
                form.reset();
              }}
            >
              <SettingsFields kind="status" />
            </AuthForm>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("columns")}</h2>
        {columns.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("noColumns")}</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {columns.map((column) => {
              const heading = (
                <div className="text-sm">
                  <p className="font-medium break-words">{column.name}</p>
                  <p className="text-muted-foreground">{types(column.type)}</p>
                </div>
              );
              return (
                <li key={column.id} className="p-3">
                  {canManage ? (
                    <ItemControls
                      title={heading}
                      confirmDelete={t("confirmDeleteColumn", { name: column.name })}
                      move={(direction) => moveColumnAction(column.id, direction)}
                      remove={() => deleteColumnAction(column.id)}
                      editor={(done) => (
                        <AuthForm
                          submitLabel={boards("save")}
                          pendingLabel={boards("saving")}
                          onSubmit={async (field) => {
                            const input = { name: field("name") };
                            const failure = await submit(() => updateColumnAction(column.id, input));
                            if (failure) return failure;
                            done();
                          }}
                        >
                          <ColumnFields name={column.name} />
                        </AuthForm>
                      )}
                    />
                  ) : (
                    heading
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {canManage && (
          <div className="flex max-w-sm flex-col gap-3">
            <h3 className="font-medium">{t("newColumn")}</h3>
            <AuthForm
              submitLabel={t("addColumn")}
              pendingLabel={boards("saving")}
              onSubmit={async (field, form) => {
                const input = { name: field("name"), type: field("type") };
                const failure = await submit(() => createColumnAction(boardId, input));
                if (failure) return failure;
                form.reset();
              }}
            >
              <ColumnFields />
            </AuthForm>
          </div>
        )}
      </section>
    </div>
  );
}
