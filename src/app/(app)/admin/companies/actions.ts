"use server";

import { asActor } from "@/server/actions";
import { createCompany, setCompanyArchived, updateCompany } from "@/server/workspaces/service";

type CompanyInput = { name: string; timeZone: string };

export async function createCompanyAction(input: CompanyInput) {
  return asActor((actor) => createCompany(actor, input));
}

export async function updateCompanyAction(id: string, input: CompanyInput) {
  return asActor((actor) => updateCompany(actor, String(id), input));
}

export async function setCompanyArchivedAction(id: string, archived: boolean) {
  return asActor((actor) => setCompanyArchived(actor, String(id), archived === true));
}
