import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { LandingPage } from "@/components/landing/landing-page";
import { contactEmail } from "@/server/env";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Landing");
  return { title: t("title"), description: t("description") };
}

// Public: it reads no data and no session. proxy.ts serves it at / to visitors.
export default async function WelcomePage() {
  // The contact address is read when the page is asked for, not when the app is built.
  await connection();
  return <LandingPage contact={contactEmail()} />;
}
