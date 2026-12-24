import { describe, expect, it } from "vitest";
import { splitLinks } from "@/lib/links";

const links = (text: string) => splitLinks(text).filter((part) => part.href).map((part) => part.href);

describe("web addresses in a comment", () => {
  it("finds http and https addresses and keeps all the text", () => {
    const text = "See https://example.com/a?b=1#c and\nhttp://example.org today";
    expect(links(text)).toEqual(["https://example.com/a?b=1#c", "http://example.org"]);
    expect(splitLinks(text).map((part) => part.text).join("")).toBe(text);
  });
  it("leaves the punctuation after an address out of it", () => {
    expect(links("Go to https://example.com/x. Or (https://example.com/y), ok?")).toEqual([
      "https://example.com/x",
      "https://example.com/y",
    ]);
    expect(links("https://en.wikipedia.org/wiki/Printer_(computing)")).toEqual([
      "https://en.wikipedia.org/wiki/Printer_(computing)",
    ]);
  });
  it.each(["javascript:alert(1)", "data:text/html,x", "ftp://example.com", "example.com", "https://"])(
    "never links %s",
    (text) => expect(links(text)).toEqual([]),
  );
});
