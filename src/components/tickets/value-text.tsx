"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { CellValue } from "@/lib/column";
import { FileList } from "./file-list";

/** A custom column as a User reads it. Dates have no time, so no time zone may move them. */
export function ValueText({ type, value }: { type: string; value?: CellValue }) {
  const t = useTranslations("Tickets");
  const format = useFormatter();
  const day = (date: string) => format.dateTime(new Date(date), { dateStyle: "medium", timeZone: "UTC" });

  if (value === undefined) return t("noValue");
  if (Array.isArray(value)) return <FileList files={value} />;
  if (typeof value === "string") return type === "DATE" ? day(value) : value;
  if ("name" in value) return value.name;
  return `${day(value.start)} – ${day(value.end)}`;
}
