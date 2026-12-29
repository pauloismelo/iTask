import { NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/shell/app-shell";
import messages from "../../messages/en.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

function render(assistant: boolean, isAdmin = false) {
  const props = { locale: "en", messages } as ComponentProps<typeof NextIntlClientProvider>;
  const shell = createElement(
    AppShell,
    { assistant, isAdmin, companies: [] } as unknown as ComponentProps<typeof AppShell>,
    "page",
  );
  return renderToStaticMarkup(createElement(NextIntlClientProvider, props, shell));
}

describe("assistant button", () => {
  const label = `aria-label="${messages.Assistant.open}"`;

  it("is there when the assistant is on", () => expect(render(true)).toContain(label));
  it("is not there when it is off", () => expect(render(false)).not.toContain(label));

  it("lists the questions for Administrators only, and only when on", () => {
    const link = 'href="/admin/assistant"';

    expect(render(true, true)).toContain(link);
    expect(render(true, false)).not.toContain(link);
    expect(render(false, true)).not.toContain(link);
  });
});
