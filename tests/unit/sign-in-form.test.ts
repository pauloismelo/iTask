import { NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SignInForm } from "@/components/auth/sign-in-form";
import messages from "../../messages/en.json";

describe("sign-in form", () => {
  const fromFile = { ...messages, SignIn: { ...messages.SignIn, submit: "Button from file" } };
  const props = { locale: "en", messages: fromFile } as ComponentProps<typeof NextIntlClientProvider>;
  const html = renderToStaticMarkup(
    createElement(NextIntlClientProvider, props, createElement(SignInForm, { returnPath: "/" })),
  );

  it("shows the text in messages/en.json", () => {
    expect(html).toContain("Button from file");
  });

  // Before the script loads, the browser submits the form itself. GET would put the password in the address.
  it("never submits the password in the address", () => {
    expect(html).toMatch(/<form[^>]*method="post"/);
  });
});
