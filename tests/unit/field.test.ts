import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Field } from "@/components/auth/field";

// Next.js keeps the previous page hidden in the document, so two forms can be there at once.
describe("Field", () => {
  it("gives two fields with the same name different IDs, each with its own label", () => {
    const field = () => createElement(Field, { name: "email", label: "Email", hint: "Hint" });
    const html = renderToStaticMarkup(createElement(Fragment, null, field(), field()));
    const ids = [...html.matchAll(/<input[^>]*\sid="([^"]+)"/g)].map((match) => match[1]);
    const labelled = [...html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map((match) => match[1]);

    expect(new Set(ids).size).toBe(2);
    expect(labelled).toEqual(ids);
  });
});
