"use server";

import { asActor } from "@/server/actions";
import { addHoliday, removeHoliday, saveSlaSettings } from "@/server/sla/settings";

export async function saveSlaAction(companyId: string, input: unknown) {
  return asActor((actor) => saveSlaSettings(actor, String(companyId), input));
}

export async function addHolidayAction(companyId: string, input: { day: string; name: string }) {
  return asActor((actor) => addHoliday(actor, String(companyId), input));
}

export async function removeHolidayAction(companyId: string, day: string) {
  return asActor((actor) => removeHoliday(actor, String(companyId), String(day)));
}
