import {
  Bell,
  Columns3,
  LockKeyhole,
  MessagesSquare,
  RefreshCw,
  ScrollText,
  SquareKanban,
  Timer,
  UsersRound,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { HeroCanvas } from "./hero-canvas";
import { TourVideo } from "./tour-video";

const FEATURES = [
  { key: "views", icon: SquareKanban, color: "text-sky-400", span: "lg:col-span-2" },
  { key: "sla", icon: Timer, color: "text-amber-300", span: "" },
  { key: "talk", icon: MessagesSquare, color: "text-emerald-400", span: "" },
  { key: "live", icon: RefreshCw, color: "text-violet-400", span: "" },
  { key: "columns", icon: Columns3, color: "text-rose-400", span: "" },
  { key: "notify", icon: Bell, color: "text-sky-400", span: "lg:col-span-3" },
] as const;

const TRUST = [
  { key: "isolation", icon: LockKeyhole },
  { key: "roles", icon: UsersRound },
  { key: "audit", icon: ScrollText },
] as const;

const button =
  "inline-flex items-center justify-center rounded-full text-sm font-semibold whitespace-nowrap transition focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none";
const filled = `${button} bg-primary text-primary-foreground shadow-lg shadow-primary/25 hover:brightness-110`;
const primary = `${filled} h-11 px-6`;
const secondary = `${button} h-11 border border-white/20 bg-white/5 px-6 backdrop-blur hover:bg-white/10`;

/** Always dark, whatever the theme chosen in the app. */
export function LandingPage({ contact }: { contact?: string }) {
  const t = useTranslations("Landing");
  const app = useTranslations("App");
  const demo = contact && `mailto:${contact}?subject=${encodeURIComponent(t("nav.demoSubject"))}`;

  const actions = (
    <div className="flex flex-wrap justify-center gap-3">
      {demo && (
        <a href={demo} className={primary}>
          {t("nav.demo")}
        </a>
      )}
      <Link href="/sign-in" className={demo ? secondary : primary}>
        {t("nav.login")}
      </Link>
    </div>
  );

  return (
    <div className="dark flex min-h-full flex-1 flex-col overflow-x-clip bg-[#0b0d1f] text-foreground scheme-dark">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b0d1f]/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-5">
          <span className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <SquareKanban aria-hidden className="size-6 text-primary" />
            {app("name")}
          </span>
          <nav aria-label={t("nav.label")} className="hidden gap-6 text-sm text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">
              {t("nav.features")}
            </a>
            <a href="#tour" className="hover:text-foreground">
              {t("nav.tour")}
            </a>
            <a href="#companies" className="hover:text-foreground">
              {t("nav.companies")}
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            <Link href="/sign-in" className="rounded-sm px-2 py-2 text-sm font-semibold hover:text-primary">
              {t("nav.login")}
            </Link>
            {demo && (
              <a href={demo} className={`${filled} h-9 px-4 max-sm:hidden`}>
                {t("nav.demo")}
              </a>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* The scene stays in view while the page scrolls, and the headline leaves it to form the board. */}
        <section className="relative isolate">
          <div
            aria-hidden
            className="absolute inset-0 -z-20 bg-[radial-gradient(60%_40%_at_50%_30%,rgb(0_115_234/0.28),transparent),radial-gradient(35%_35%_at_80%_65%,rgb(139_92_246/0.2),transparent)]"
          />
          <div aria-hidden className="sticky top-16 -z-10 h-[calc(100svh-4rem)]">
            <HeroCanvas />
          </div>
          <div className="relative -mt-[calc(100svh-4rem)] flex min-h-[calc(100svh-4rem)] items-center px-5 py-16">
            {/* Keeps the headline readable over the cards. */}
            <div
              aria-hidden
              className="absolute inset-0 -z-10 bg-[radial-gradient(95%_42%_at_50%_50%,rgb(11_13_31/0.88)_30%,transparent)] sm:bg-[radial-gradient(38%_48%_at_50%_45%,rgb(11_13_31/0.8),transparent)]"
            />
            <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
              <p className="rounded-full border border-white/15 bg-white/5 px-4 py-1 text-xs font-semibold tracking-widest text-primary uppercase">
                {t("hero.eyebrow")}
              </p>
              <h1 className="text-5xl font-extrabold tracking-tight text-balance sm:text-7xl">{t("hero.title")}</h1>
              <p className="max-w-2xl text-lg text-pretty text-muted-foreground">{t("hero.lead")}</p>
              {actions}
              <a href="#features" className="link text-sm">
                {t("hero.more")}
              </a>
            </div>
          </div>
          {/* Room to see the board once it is formed. */}
          <div aria-hidden className="h-[70svh] motion-reduce:hidden" />
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-40 bg-linear-to-t from-[#0b0d1f]" />
        </section>

        <section id="features" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-24">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("features.title")}</h2>
          <p className="mt-3 text-muted-foreground">{t("features.lead")}</p>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ key, icon: Icon, color, span }) => (
              <li
                key={key}
                className={`rounded-2xl border border-white/10 bg-linear-to-b from-white/[0.07] to-white/[0.02] p-6 transition hover:-translate-y-1 hover:border-primary/50 ${span}`}
              >
                <Icon aria-hidden className={`size-7 ${color}`} />
                <h3 className="mt-4 text-lg font-semibold">{t(`features.${key}.title`)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`features.${key}.body`)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="tour" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 pb-24">
          <h2 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">{t("tour.title")}</h2>
          <p className="mt-3 mb-10 text-center text-muted-foreground">{t("tour.lead")}</p>
          <TourVideo label={t("tour.video")} />
        </section>

        <section id="companies" className="scroll-mt-20 border-y border-white/10 bg-white/[0.02]">
          <div className="mx-auto w-full max-w-6xl px-5 py-24">
            <h2 className="max-w-xl text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              {t("companies.title")}
            </h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">{t("companies.lead")}</p>
            <ul className="mt-12 grid gap-10 md:grid-cols-3">
              {TRUST.map(({ key, icon: Icon }) => (
                <li key={key} className="border-l-2 border-primary/60 pl-5">
                  <Icon aria-hidden className="size-6 text-primary" />
                  <h3 className="mt-3 font-semibold">{t(`companies.${key}.title`)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`companies.${key}.body`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-5 py-28 text-center">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">{t("cta.title")}</h2>
          <p className="max-w-xl text-muted-foreground">{t("cta.lead")}</p>
          {actions}
        </section>
      </main>

      <footer className="mt-auto border-t border-white/10">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap justify-between gap-3 px-5 py-8 text-sm text-muted-foreground">
          <p>
            © {new Date().getFullYear()} {app("name")}. {t("footer.rights")}
          </p>
          <Link href="/privacy" className="hover:text-foreground">
            {t("footer.privacy")}
          </Link>
        </div>
      </footer>
    </div>
  );
}
