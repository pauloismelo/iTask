import Link from "next/link";
import { useTranslations } from "next-intl";
import { SignOutButton } from "@/components/auth/sign-out-button";

// No check here: layouts are not rendered again on navigation. Each page calls requirePageActor().
export default function AppLayout({ children }: LayoutProps<"/">) {
  const t = useTranslations("App");

  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b p-4">
        <Link href="/" className="font-semibold">
          {t("name")}
        </Link>
        <nav className="flex items-center gap-4">
          <Link href="/account" className="text-sm underline-offset-4 hover:underline">
            {t("account")}
          </Link>
          <SignOutButton />
        </nav>
      </header>
      <main className="flex flex-1 flex-col gap-4 p-4">{children}</main>
    </>
  );
}
