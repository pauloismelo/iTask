"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Field } from "@/components/auth/field";
import { Label } from "@/components/ui/label";
import { BOARD_COLORS, MEANINGS } from "@/lib/board-colors";
import { COLUMN_TYPES } from "@/lib/column";

const select = "h-8 rounded-lg border border-input bg-background px-2 text-sm";

type Values = { name?: string; color?: string; meaning?: string };

/** Name and color of a group; a status also has a meaning. */
export function SettingsFields({ kind, values }: { kind: "group" | "status"; values?: Values }) {
  const t = useTranslations("Settings");
  const colors = useTranslations("Colors");
  const meanings = useTranslations("Meanings");
  const colorId = useId();
  const meaningId = useId();

  return (
    <>
      <Field
        name="name"
        autoComplete="off"
        maxLength={60}
        label={t(kind === "group" ? "groupName" : "statusName")}
        defaultValue={values?.name}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor={colorId}>{t("color")}</Label>
        <select id={colorId} name="color" defaultValue={values?.color ?? "blue"} className={select}>
          {BOARD_COLORS.map((color) => (
            <option key={color} value={color}>
              {colors(color)}
            </option>
          ))}
        </select>
      </div>
      {kind === "status" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={meaningId}>{t("meaning")}</Label>
          <select
            id={meaningId}
            name="meaning"
            defaultValue={values?.meaning ?? "NEW"}
            aria-describedby={`${meaningId}-hint`}
            className={select}
          >
            {MEANINGS.map((meaning) => (
              <option key={meaning} value={meaning}>
                {meanings(meaning)}
              </option>
            ))}
          </select>
          <p id={`${meaningId}-hint`} className="text-sm text-muted-foreground">
            {t("meaningHint")}
          </p>
        </div>
      )}
    </>
  );
}

/** A column's name; a new one also gets its type, which never changes. */
export function ColumnFields({ name }: { name?: string }) {
  const t = useTranslations("Settings");
  const types = useTranslations("ColumnTypes");
  const typeId = useId();

  return (
    <>
      <Field name="name" autoComplete="off" maxLength={60} label={t("columnName")} defaultValue={name} />
      {name === undefined && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={typeId}>{t("columnType")}</Label>
          <select id={typeId} name="type" defaultValue="TEXT" className={select}>
            {COLUMN_TYPES.map((type) => (
              <option key={type} value={type}>
                {types(type)}
              </option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}
