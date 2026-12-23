"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { Field } from "@/components/auth/field";
import { Label } from "@/components/ui/label";

export function CompanyFields({
  timeZones,
  name,
  timeZone,
}: {
  timeZones: string[];
  name?: string;
  timeZone?: string;
}) {
  const t = useTranslations("Companies");
  const id = useId();
  // A saved zone may be an alias that this server does not list.
  const options = timeZone && !timeZones.includes(timeZone) ? [timeZone, ...timeZones] : timeZones;

  return (
    <>
      <Field name="name" autoComplete="off" maxLength={100} label={t("name")} defaultValue={name} />
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{t("timeZone")}</Label>
        <select
          id={id}
          name="timeZone"
          required
          defaultValue={timeZone ?? ""}
          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
        >
          <option value="" disabled>
            {t("chooseTimeZone")}
          </option>
          {options.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
