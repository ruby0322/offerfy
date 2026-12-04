import type { Metadata, Viewport } from "next";
import { Fraunces, Source_Sans_3 } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import GoogleTagManager from "@/components/analytics/GoogleTagManager";
import ServiceWorkerRegistration from "@/components/ServiceWorkerRegistration";
import ThemeColorMeta from "@/components/ThemeColorMeta";
import ThemeProvider from "@/components/ThemeProvider";
import ToastProvider from "@/components/Toaster";
import { routing } from "@/i18n/routing";
import { resolveLocale } from "@/lib/locale";
import { manifestPath, THEME_COLOR_LIGHT } from "@/lib/pwa";
import { EMPLOYER_COUNT, pageMetadata, SITE_NAME, SITE_URL } from "@/lib/seo";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
});

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600"],
  variable: "--font-ui",
});

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

/**
 * The colour the browser paints its own chrome and the installed app's title
 * bar, which is the one piece of theming that has to be declared rather than
 * inherited.
 *
 * One value, not a `prefers-color-scheme` pair: ThemeProvider defaults to
 * light whatever the OS says, so keying this on the media query would have
 * put a near-black bar above a light page for every dark-OS reader who never
 * opened the picker. components/ThemeColorMeta.tsx moves it on from here once
 * next-themes has resolved what the page is actually wearing.
 *
 * `maximumScale` is deliberately absent: pinning it is what stops a reader
 * zooming, and AGENTS.md §7 already carries the iOS focus-zoom rule that
 * people reach for it to fix.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: THEME_COLOR_LIGHT,
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: localeParam } = await params;
  const locale = resolveLocale(localeParam);
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL(SITE_URL),
    ...pageMetadata({
      locale,
      href: "/",
      title: t("title"),
      description: t("description", { count: EMPLOYER_COUNT }),
    }),
    // This locale's manifest, not a shared root one: see lib/pwa.ts.
    manifest: manifestPath(locale),
    // iOS reads the manifest for `display`, but only from 15.4 on, and the
    // title and status bar are still Apple's own metas.
    appleWebApp: {
      capable: true,
      title: SITE_NAME,
      statusBarStyle: "default",
    },
    // The same claim under Apple's older name, because `capable: true` above
    // now renders only the standardised `mobile-web-app-capable` -- which is
    // the right name, and is not the one an iPhone that has not been updated
    // in a while is looking for. Both is two lines of head and no downside.
    other: { "apple-mobile-web-app-capable": "yes" },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale: localeParam } = await params;
  const locale = resolveLocale(localeParam);
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale} className={`${fraunces.variable} ${sourceSans.variable}`} suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <ThemeColorMeta />
          <NextIntlClientProvider locale={locale} messages={messages}>
            <ToastProvider>{children}</ToastProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
        <GoogleTagManager />
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
