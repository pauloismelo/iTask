"use server";

import { asActor } from "@/server/actions";
import { setEmailSetting } from "@/server/notifications/settings";

export async function setEmailSettingAction(input: unknown) {
  return asActor((actor) => setEmailSetting(actor, input));
}
