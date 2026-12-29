import { NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/shell/app-shell";
import messages from "../../messages/en.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/w/acme" }));

function render(isAdmin: boolean, companies = [{ id: "acme", name: "Acme", archived: false }]) {
  const props = { locale: "en", messages } as ComponentProps<typeof NextIntlClientProvider>;
  const shell = createElement(AppShell, { isAdmin, companies } as ComponentProps<typeof AppShell>, "page content");
  return renderToStaticMarkup(createElement(NextIntlClientProvider, props, shell));
}

describe("sidebar", () => {
  it("lists the companies and marks the current one", () => {
    expect(render(false)).toMatch(
      /<a[^>]*aria-current="page"[^>]*href="\/w\/acme"|<a[^>]*href="\/w\/acme"[^>]*aria-current="page"/,
    );
  });

  it("shows the administration section only to Administrators", () => {
    for (const path of ["/admin/companies", "/admin/people", "/admin/invitations"]) {
      expect(render(true)).toContain(`href="${path}"`);
      expect(render(false)).not.toContain(`href="${path}"`);
    }
  });

  it("has Help just below Account", () => {
    for (const isAdmin of [true, false]) {
      expect(render(isAdmin)).toMatch(/href="\/account".*?<\/a><a[^>]*href="\/help"/);
    }
  });

  it("says when there are no companies", () => {
    expect(render(false, [])).toContain(messages.Shell.noCompanies);
  });

  it("can be reached and opened by keyboard", () => {
    const html = render(false);

    expect(html).toContain('href="#content"');
    expect(html).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-controls="sidebar"|<button[^>]*aria-controls="sidebar"[^>]*aria-expanded="false"/,
    );
  });
});
