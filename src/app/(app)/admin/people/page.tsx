import { getTranslations } from "next-intl/server";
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
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <ul className="flex flex-col divide-y rounded-lg border">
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
