import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import OfflineRetry from "@/components/OfflineRetry";
import { resolveLocale } from "@/lib/locale";

type Props = {
  params: Promise<{ locale: string }>;
};

/**
 * The page the service worker hands back when a navigation cannot reach the
 * network. Precached at install, one per locale.
 *
 * No Nav and no Footer on purpose. Both read signed-in state over the network,
 * which is the one thing that definitely is not available here, so they would
 * render as a row of placeholders above a message about there being no
 * network. Nothing on this page fetches anything.
 *
 * noindex because it is furniture, not a page: it says nothing about Offerfy
 * to anyone who arrives from a search.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function OfflinePage({ params }: Props) {
  const { locale: localeParam } = await params;
  const locale = resolveLocale(localeParam);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "pwa" });

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-5 py-16">
      <h1 className="font-display text-3xl">{t("offline.title")}</h1>
      <p className="text-muted-foreground">{t("offline.lead")}</p>
      <div className="mt-2">
        <OfflineRetry label={t("offline.retry")} />
      </div>
    </main>
  );
}
