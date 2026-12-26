"use client";

import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { chooseTheme, watchTheme } from "@/lib/theme";

const isDark = () => document.documentElement.classList.contains("dark");

export function ThemeToggle() {
  const t = useTranslations("Shell");
  const dark = useSyncExternalStore(watchTheme, isDark, () => false);

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("darkMode")}
      title={t("darkMode")}
      aria-pressed={dark}
      onClick={() => chooseTheme(!dark)}
    >
      {/* Drawn by the page's class, so the right one shows before the scripts load. */}
      <Moon aria-hidden className="size-5 dark:hidden" />
      <Sun aria-hidden className="hidden size-5 dark:block" />
    </Button>
  );
}
