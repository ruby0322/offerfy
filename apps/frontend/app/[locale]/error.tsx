"use client";

import { useLocale, useTranslations } from "next-intl";
import ErrorReport from "@/components/ErrorReport";

/**
 * The boundary for everything under `/[locale]`, which is every page a reader
 * ever opens.
 *
 * It sits inside the locale layout, so next-intl's provider is above it and
 * the strings are translated like any others. The root boundary in
 * `app/global-error.tsx` is the one that cannot assume that, and is only
 * reached when the layout itself throws.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errorPage");
  const locale = useLocale();
  return (
    <ErrorReport
      error={error}
      reset={reset}
      homeHref={`/${locale}`}
      labels={{
        title: t("title"),
        lead: t("lead"),
        retry: t("retry"),
        copy: t("copy"),
        copied: t("copied"),
        home: t("home"),
      }}
    />
  );
}
