import { describe, expect, it } from "vitest";
import { searchHelp } from "@/lib/help-search";
import { allArticles, getArticle, helpSections, listArticles } from "@/server/help/articles";
import messages from "../../messages/en.json";

const ROLES = ["USER", "TECHNICAL", "ADMIN"] as const;

/** Every text on screen, with placeholders turned into a pattern. */
function labels(node: unknown): RegExp[] {
  if (typeof node !== "string") return Object.values(node as object).flatMap(labels);
  const escaped = node.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^{}]*\}/g, ".+");
  return [new RegExp(`^${escaped}$`)];
}

describe("help articles", () => {
  const articles = allArticles();

  it("has articles for every role", () => {
    for (const role of ROLES) expect(listArticles(role).length).toBeGreaterThan(0);
  });

  it("links only to articles its readers can open", () => {
    for (const article of articles) {
      for (const [, slug] of article.body.matchAll(/\]\(\/help\/([a-z0-9-]+)[^)]*\)/g)) {
        for (const role of article.roles) {
          expect(getArticle(slug, role), `${article.slug} -> ${slug} as ${role}`).toBeDefined();
        }
      }
    }
  });

  it("writes in bold only what is on screen", () => {
    const known = labels(messages);
    const unknown = articles.flatMap((article) =>
      [...article.body.matchAll(/\*\*([^*]+)\*\*/g)]
        .map(([, name]) => name)
        .filter((name) => !known.some((label) => label.test(name)))
        .map((name) => `${article.slug}: ${name}`),
    );

    expect(unknown).toEqual([]);
  });

  it("names a category the screen can title", () => {
    for (const article of articles) expect(messages.Help.categories).toHaveProperty(article.category);
  });

  it("gives no article to a role it is not for", () => {
    for (const article of articles) {
      for (const role of ROLES) {
        expect(getArticle(article.slug, role) !== undefined).toBe(article.roles.includes(role));
      }
    }
    expect(getArticle("../../package", "ADMIN")).toBeUndefined();
  });

  it("is cut into sections with their own ids, for search and a later chatbot", () => {
    const sections = helpSections();

    expect(new Set(sections.map((section) => section.id)).size).toBe(sections.length);
    for (const section of sections) {
      expect(section.text).not.toBe("");
      expect(section.text).not.toMatch(/\*\*|\]\(|^#/m);
      expect(section.roles.length).toBeGreaterThan(0);
    }
    expect(helpSections("USER").every((section) => section.roles.includes("USER"))).toBe(true);
    expect(helpSections("USER").length).toBeLessThan(helpSections("ADMIN").length);
  });
});

describe("help search", () => {
  const entries = [
    { slug: "a", title: "Attaching files", keywords: ["upload"], text: "Up to 25 MB each." },
    { slug: "b", title: "Comments", keywords: [], text: "A comment can carry files." },
  ];
  const found = (query: string) => searchHelp(entries, query).map((result) => result.slug);

  it("lists nothing without a query", () => expect(found("  ")).toEqual([]));
  it("puts a title match before a text match", () => expect(found("files")).toEqual(["a", "b"]));
  it("needs every word, ignoring case and accents", () => {
    expect(found("COMMENT files")).toEqual(["b"]);
    expect(found("cómment")).toEqual(["b"]);
    expect(found("files zebra")).toEqual([]);
  });
  it("finds keywords", () => expect(found("upload")).toEqual(["a"]));
  it("shows the text around the match", () => expect(searchHelp(entries, "25")[0].snippet).toContain("25 MB"));
});
