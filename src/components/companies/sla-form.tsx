"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, useId, useState, useTransition } from "react";
import {
  addHolidayAction,
  removeHolidayAction,
  saveSlaAction,
} from "@/app/(app)/admin/companies/[companyId]/sla/actions";
import { Button } from "@/components/ui/button";
import { PRIORITY_NAMES, type PriorityName, type PriorityTargets, type Target } from "@/lib/sla";

type Settings = {
  enabled: boolean;
  days: number[];
  start: string;
  end: string;
  targets: Record<PriorityName, PriorityTargets>;
};
type Holiday = { day: string; name: string };
type Outcome = Awaited<ReturnType<typeof saveSlaAction>>;

const control = "h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm";

/** Runs one change and says how it went. */
function useChange() {
  const errors = useTranslations("SlaErrors");
  const [result, setResult] = useState<{ error?: string }>();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<Outcome>, after?: () => void) {
    setResult(undefined);
    startTransition(async () => {
      const outcome = await action().catch(() => undefined);
      if (!outcome?.ok) return setResult({ error: errors(outcome ? outcome.code : "UNAVAILABLE") });
      setResult({});
      after?.();
    });
  }

  return { run, pending, result, clear: () => setResult(undefined) };
}

const Refusal = ({ result }: { result?: { error?: string } }) =>
  result?.error ? (
    <p role="alert" className="text-sm text-destructive">
      {result.error}
    </p>
  ) : null;

export function SlaForm({ companyId, readOnly, sla }: { companyId: string; readOnly: boolean; sla: Settings }) {
  const t = useTranslations("Sla");
  const priorities = useTranslations("Priorities");
  const format = useFormatter();
  const [form, setForm] = useState<Settings>({
    enabled: sla.enabled,
    days: sla.days,
    // A time field has no 24:00: midnight stands for the end of the day.
    start: sla.start,
    end: sla.end === "24:00" ? "00:00" : sla.end,
    targets: sla.targets,
  });
  const { run, pending, result, clear } = useChange();

  function edit(change: Partial<Settings>) {
    clear();
    setForm((current) => ({ ...current, ...change }));
  }
  const editTargets = (priority: PriorityName, change: Partial<PriorityTargets>) =>
    edit({ targets: { ...form.targets, [priority]: { ...form.targets[priority], ...change } } });

  function submit(event: FormEvent) {
    event.preventDefault();
    run(() => saveSlaAction(companyId, { ...form, end: form.end === "00:00" ? "24:00" : form.end }));
  }

  // 2026-03-02 is a Monday.
  const weekday = (day: number) =>
    format.dateTime(new Date(Date.UTC(2026, 2, 1 + day)), { weekday: "long", timeZone: "UTC" });

  const target = (priority: PriorityName, kind: "response" | "resolution") => {
    const value = form.targets[priority][kind];
    const change = (next: Partial<Target>) => editTargets(priority, { [kind]: { ...value, ...next } });
    const label = `${priorities(priority)}: ${t(kind)}`;
    return (
      <span className="flex items-center gap-1">
        <span className="w-28 text-muted-foreground">{t(kind)}</span>
        <input
          type="number"
          min={1}
          max={999}
          required
          value={value.value || ""}
          onChange={(event) => change({ value: Number(event.target.value) })}
          aria-label={label}
          className={`${control} w-20`}
        />
        <select
          value={value.unit}
          onChange={(event) => change({ unit: event.target.value as Target["unit"] })}
          aria-label={t("unitOf", { label })}
          className={control}
        >
          <option value="HOURS">{t("hours")}</option>
          <option value="DAYS">{t("days")}</option>
        </select>
      </span>
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col items-start gap-4 text-sm">
      <label className="flex items-center gap-2 font-medium">
        <input
          type="checkbox"
          checked={form.enabled}
          disabled={readOnly}
          onChange={(event) => edit({ enabled: event.target.checked })}
        />
        {t("enabled")}
      </label>

      <fieldset disabled={readOnly} className="flex flex-col gap-2">
        <legend className="mb-2 text-lg font-medium">{t("businessHours")}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => (
            <label key={day} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={form.days.includes(day)}
                onChange={(event) =>
                  edit({ days: event.target.checked ? [...form.days, day] : form.days.filter((d) => d !== day) })
                }
              />
              {weekday(day)}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          {(["start", "end"] as const).map((side) => (
            <label key={side} className="flex items-center gap-2">
              {t(side)}
              <input
                type="time"
                required
                value={form[side]}
                onChange={(event) => edit({ [side]: event.target.value })}
                className={control}
              />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={readOnly} className="flex w-full flex-col gap-2">
        <legend className="mb-2 text-lg font-medium">{t("targets")}</legend>
        <p className="text-muted-foreground">{t("dayMeaning")}</p>
        {PRIORITY_NAMES.map((priority) => (
          <div
            key={priority}
            role="group"
            aria-label={priorities(priority)}
            className="flex flex-col gap-2 rounded-lg border p-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-6"
          >
            <span className="w-20 font-medium">{priorities(priority)}</span>
            {target(priority, "response")}
            {target(priority, "resolution")}
            <select
              value={form.targets[priority].aroundClock ? "always" : "business"}
              onChange={(event) => editTargets(priority, { aroundClock: event.target.value === "always" })}
              aria-label={t("clockOf", { priority: priorities(priority) })}
              className={`${control} self-start lg:self-auto`}
            >
              <option value="business">{t("businessClock")}</option>
              <option value="always">{t("alwaysClock")}</option>
            </select>
          </div>
        ))}
      </fieldset>

      <Refusal result={result} />
      {!readOnly && (
        <span className="flex items-center gap-3">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? t("saving") : t("save")}
          </Button>
          <span role="status">{result && !result.error && t("saved")}</span>
        </span>
      )}
    </form>
  );
}

export function Holidays({
  companyId,
  readOnly,
  holidays,
}: {
  companyId: string;
  readOnly: boolean;
  holidays: Holiday[];
}) {
  const t = useTranslations("Sla");
  const format = useFormatter();
  const id = useId();
  const [day, setDay] = useState("");
  const [name, setName] = useState("");
  const { run, pending, result } = useChange();
  const written = (date: string) => format.dateTime(new Date(date), { dateStyle: "medium", timeZone: "UTC" });

  return (
    <section aria-labelledby={id} className="flex flex-col items-start gap-2 text-sm">
      <h2 id={id} className="text-lg font-medium">
        {t("holidays")}
      </h2>
      {holidays.length === 0 ? (
        <p className="text-muted-foreground">{t("noHolidays")}</p>
      ) : (
        <ul className="flex w-full max-w-md flex-col divide-y rounded-lg border">
          {holidays.map((holiday) => (
            <li key={holiday.day} className="flex items-center justify-between gap-2 p-2">
              <span className="min-w-0 break-words">
                {written(holiday.day)} · {holiday.name}
              </span>
              {!readOnly && (
                <Button
                  variant="ghost"
                  size="xs"
                  disabled={pending}
                  aria-label={t("removeHoliday", { name: holiday.name })}
                  onClick={() => run(() => removeHolidayAction(companyId, holiday.day))}
                >
                  {t("remove")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            run(
              () => addHolidayAction(companyId, { day, name }),
              () => {
                setDay("");
                setName("");
              },
            );
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <label className="flex flex-col gap-1">
            {t("date")}
            <input
              type="date"
              required
              value={day}
              onChange={(event) => setDay(event.target.value)}
              className={control}
            />
          </label>
          <label className="flex flex-col gap-1">
            {t("holidayName")}
            <input
              required
              maxLength={100}
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={control}
            />
          </label>
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            {t("addHoliday")}
          </Button>
        </form>
      )}
      <Refusal result={result} />
    </section>
  );
}
