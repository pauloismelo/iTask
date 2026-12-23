import { NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import Home from "@/app/page";

describe("sample page", () => {
  it("shows the text in messages/en.json", () => {
    const fromFile = { ...messages, Home: { title: "Title from file", description: "Text from file" } };
    const props = { locale: "en", messages: fromFile } as ComponentProps<typeof NextIntlClientProvider>;
    const html = renderToStaticMarkup(createElement(NextIntlClientProvider, props, createElement(Home)));

    expect(html).toContain("Title from file");
    expect(html).toContain("Text from file");
  });
});
