// No "server-only" here: tests import this module.
// The user guide: one Markdown file per article in content/help. See docs/help/spec.md.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { headingId, plainText } from "@/lib/help-text";

const ROLES = ["USER", "TECHNICAL", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];
/** In the order the screen lists them. */
export const CATEGORIES = ["start", "tickets", "views", "notifications", "sla", "admin", "troubleshooting"] as const;

const list = z.string().transform((text) => text.split(",").map((item) => item.trim()));
const header = z.strictObject({
  title: z.string().min(1),
  summary: z.string().min(1),
  category: z.enum(CATEGORIES),
  order: z.coerce.number().int(),
  roles: list.pipe(z.array(z.enum(ROLES)).min(1)),
  keywords: list,
});

export type Article = z.infer<typeof header> & { slug: string; body: string };

const FOLDER = join(process.cwd(), "content", "help");

function read(file: string): Article {
  const [, head, body] = readFileSync(join(FOLDER, file), "utf8").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  if (!head) throw new Error(`${file} has no header`);
  const fields = head.split("\n").map((line) => {
    const colon = line.indexOf(":");
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
  });
  return { ...header.parse(Object.fromEntries(fields)), slug: file.replace(/\.md$/, ""), body: body.trim() };
}

let cache: Article[] | undefined;

export function allArticles() {
  // Read once in production. While developing, an edit shows on the next load.
  if (cache && process.env.NODE_ENV === "production") return cache;
  cache = readdirSync(FOLDER)
    .filter((file) => file.endsWith(".md"))
    .map(read)
    .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.order - b.order);
  return cache;
}

export const listArticles = (role: Role) => allArticles().filter((article) => article.roles.includes(role));

/** Looked up among those listed, so an address can never reach another file. */
export const getArticle = (slug: string, role: Role) => listArticles(role).find((article) => article.slug === slug);

/** Every article cut at its "##" headings: what a chatbot is to index. */
export function helpSections(role?: Role) {
  return (role ? listArticles(role) : allArticles()).flatMap(({ slug, title, roles, body }) =>
    body.split(/^(?=## )/m).flatMap((part) => {
      const heading = part.match(/^## (.+)/)?.[1];
      const text = plainText(heading ? part.slice(part.indexOf("\n") + 1) : part);
      if (!text) return [];
      const id = heading ? `${slug}#${headingId(heading)}` : slug;
      const markdown = (heading ? part.slice(part.indexOf("\n") + 1) : part).trim();
      return [{ id, slug, title, heading, roles, text, markdown }];
    }),
  );
}
