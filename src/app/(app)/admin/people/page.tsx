import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PersonRow } from "@/components/people/person-row";
import { requirePageAdmin } from "@/server/actor";
import { listPeople } from "@/server/people/service";

async function People() {
  const actor = await requirePageAdmin();
  const t = await getTranslations("People");
  if (!actor) {
    const common = await getTranslations("App");
    return <p role="alert">{common("forbidden")}</p>;
  }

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

export default function PeoplePage() {
  const t = useTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <People />
    </Suspense>
  );
}
