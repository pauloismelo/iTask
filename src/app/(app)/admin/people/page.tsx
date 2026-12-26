import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { Suspense } from "react";
import { PersonRow } from "@/components/people/person-row";
import { requirePageAdmin } from "@/server/actor";
import type { Actor } from "@/server/db";
import { listPeople } from "@/server/people/service";

async function People({ actor }: { actor: Actor }) {
  const t = await getTranslations("People");

  // Never empty: it holds at least the person looking at it.
  const { people, companies } = await listPeople(actor);

  return (
    <>
      <PageHeader title={t("title")} />
      <ul className="surface flex flex-col divide-y">
        {people.map((person) => (
          <PersonRow key={person.id} person={person} companies={companies} isSelf={person.id === actor.id} />
        ))}
      </ul>
    </>
  );
}

export default async function PeoplePage() {
  // Before anything is streamed, so a refusal still answers 403.
  const actor = await requirePageAdmin();
  const t = await getTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <People actor={actor} />
    </Suspense>
  );
}
