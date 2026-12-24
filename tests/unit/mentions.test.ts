import { describe, expect, it } from "vitest";
import { hasMention, mentionQuery, splitMentions } from "@/lib/mentions";

const marked = (text: string, names: string[]) =>
  splitMentions(text, names).filter((part) => part.mention).map((part) => part.text);

describe("mentions in a text", () => {
  it("finds @Name wherever it stands alone", () => {
    for (const text of ["@Ann Lee", "hi @Ann Lee, look", "(@Ann Lee)\nok"]) {
      expect(hasMention(text, "Ann Lee")).toBe(true);
    }
    for (const text of ["Ann Lee", "@Ann Leeds", "mail@Ann Lee", "@Ann"]) {
      expect(hasMention(text, "Ann Lee")).toBe(false);
    }
  });
  it("marks the longest name first, keeping all the text", () => {
    const text = "@Ann and @Ann Lee (.*) @Bo";
    expect(marked(text, ["Ann", "Ann Lee", "(.*)"])).toEqual(["@Ann", "@Ann Lee"]);
    expect(splitMentions(text, ["Ann", "Ann Lee"]).map((part) => part.text).join("")).toBe(text);
  });
  it("reads what is being typed after an @ at the caret", () => {
    expect(mentionQuery("hi @an", 6)).toEqual({ start: 3, query: "an" });
    expect(mentionQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionQuery("@Ann Le and more", 7)).toEqual({ start: 0, query: "Ann Le" });
    expect(mentionQuery("a@b", 3)).toBeUndefined();
    expect(mentionQuery("@ann\nx", 6)).toBeUndefined();
    expect(mentionQuery("no at", 5)).toBeUndefined();
  });
});
