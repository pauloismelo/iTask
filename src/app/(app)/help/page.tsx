import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { HelpSearch } from "@/components/help/help-search";
import { plainText } from "@/lib/help-text";
import { requirePageActor } from "@/server/actor";
import { CATEGORIES, listArticles } from "@/server/help/articles";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Help");
  return { title: t("title") };
}

export default async function HelpPage() {
  const actor = await requirePageActor();
  const t = await getTranslations("Help");
  const articles = listArticles(actor.role);
  const entries = articles.map(({ slug, title, summary, keywords, body }) => ({
    slug,
    title,
    keywords,
    text: plainText(`${summary}\n${body}`),
  }));

  return (
    <div className="flex w-full max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("description")}</p>
      <HelpSearch entries={entries}>
        {CATEGORIES.map((category) => {
          const inside = articles.filter((article) => article.category === category);
          if (inside.length === 0) return null;
          return (
            <section key={category} className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">{t(`categories.${category}`)}</h2>
              <ul className="surface flex flex-col divide-y">
                {inside.map((article) => (
                  <li key={article.slug}>
                    <Link href={`/help/${article.slug}`} className="flex flex-col gap-0.5 p-3 hover:bg-muted/50">
                      <span className="font-semibold">{article.title}</span>
                      <span className="text-sm text-muted-foreground">{article.summary}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </HelpSearch>
    </div>
  );
}
