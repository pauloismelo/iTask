import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Markdown } from "@/components/help/markdown";
import { PageHeader } from "@/components/shell/page-header";
import { requirePageActor } from "@/server/actor";
import { getArticle } from "@/server/help/articles";

async function load(params: PageProps<"/help/[slug]">["params"]) {
  const actor = await requirePageActor();
  // An article for another role is the same as one that does not exist.
  return getArticle((await params).slug, actor.role) ?? notFound();
}

export async function generateMetadata({ params }: PageProps<"/help/[slug]">): Promise<Metadata> {
  return { title: (await load(params)).title };
}

export default async function HelpArticlePage({ params }: PageProps<"/help/[slug]">) {
  const article = await load(params);
  const t = await getTranslations("Help");

  return (
    <article className="flex w-full max-w-3xl flex-col gap-4">
      <PageHeader title={article.title} back={{ href: "/help", label: t("back") }} description={article.summary} />
      <Markdown>{article.body}</Markdown>
    </article>
  );
}
