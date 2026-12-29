import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Markdown } from "@/components/help/markdown";
import { PageHeader } from "@/components/shell/page-header";
import { requirePageAdmin } from "@/server/actor";
import { listQuestions, SHOWN, type Shown } from "@/server/assistant/log";
import type { Actor } from "@/server/db";
import { assistantEnv } from "@/server/env";

async function Questions({ actor, shown }: { actor: Actor; shown: Shown }) {
  const t = await getTranslations("AssistantLog");
  const roles = await getTranslations("Roles");
  const format = await getFormatter();
  const questions = await listQuestions(actor, shown);

  if (questions.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <ul className="surface flex flex-col divide-y text-sm">
      {questions.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-2 p-3">
          <p className="font-semibold break-words">{entry.question}</p>
          <p className="text-muted-foreground">
            {[
              format.dateTime(entry.day, { dateStyle: "medium", timeZone: "UTC" }),
              roles(entry.role),
              entry.answered ? t("answered") : t("unanswered"),
              entry.useful === null ? t("unmarked") : entry.useful ? t("useful") : t("notUseful"),
            ].join(" · ")}
          </p>
          <details>
            <summary className="link w-fit cursor-pointer">{t("answer")}</summary>
            <div className="mt-2 flex flex-col gap-2">
              <Markdown>{entry.answer}</Markdown>
              <p className="text-muted-foreground">
                {t("details", { sources: entry.sources.join(", ") || "-", model: entry.model })}
              </p>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

export default async function AssistantPage({ searchParams }: PageProps<"/admin/assistant">) {
  // Before anything is streamed, so a refusal still answers 403.
  const actor = await requirePageAdmin();
  if (!assistantEnv()) notFound();
  const { show } = await searchParams;
  const shown = SHOWN.find((option) => option === show) ?? "all";
  const t = await getTranslations("AssistantLog");
  const app = await getTranslations("App");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <nav aria-label={t("filter")} className="flex flex-wrap gap-4 text-sm">
        {SHOWN.map((option) => (
          <Link
            key={option}
            href={option === "all" ? "/admin/assistant" : `/admin/assistant?show=${option}`}
            aria-current={option === shown ? "page" : undefined}
            className="link aria-[current=page]:font-bold aria-[current=page]:underline"
          >
            {t(`shown.${option}`)}
          </Link>
        ))}
      </nav>
      <Suspense key={shown} fallback={<p className="text-sm text-muted-foreground">{app("loading")}</p>}>
        <Questions actor={actor} shown={shown} />
      </Suspense>
    </>
  );
}
