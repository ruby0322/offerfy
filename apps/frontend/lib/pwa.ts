import { getPathname } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";

/**
 * Everything the installable app is made of, in one module.
 *
 * The manifest is served per locale (`app/[locale]/manifest.webmanifest`)
 * rather than once at the root, because `localePrefix` is `always` and
 * `localeDetection` is false: a root `start_url` of `/` is a 308 to `/en`, so
 * a reader who installed from `/zh-TW` would have launched the app into
 * English every time. The three manifests share one `id`, so they are three
 * descriptions of the same installed app rather than three apps.
 */

/** `--paper`, light and dark, from app/[locale]/globals.css. */
export const THEME_COLOR_LIGHT = "#f6f1e8";
export const THEME_COLOR_DARK = "#161411";

/**
 * The three flats the mark is drawn from -- `--sheet`, `--rule`, `--clay`.
 * Literal rather than `var()`: these are rendered by next/og into a PNG,
 * where there is no stylesheet and no theme to follow.
 */
export const MARK_FIELD = "#FFFBF7";
export const MARK_FRAME = "#E3D8C8";
export const MARK_INK = "#A35C3A";

/** Where an installed launcher opens. The product, not the landing page. */
export const PWA_START_PATH = "/dashboard";

/** The one page the service worker precaches, so a cold offline load says so. */
export const OFFLINE_PATH = "/offline";

export const PWA_ICON_PATHS = {
  any192: "/icons/icon-192.png",
  any512: "/icons/icon-512.png",
  maskable512: "/icons/maskable-512.png",
} as const;

export function manifestPath(locale: AppLocale): string {
  return `/${locale}/manifest.webmanifest`;
}

export function localePath(href: string, locale: AppLocale): string {
  return getPathname({ href, locale });
}

export type ManifestStrings = {
  name: string;
  shortName: string;
  description: string;
  shortcuts: { jobs: string; start: string };
};

type ManifestIcon = {
  src: string;
  sizes: string;
  type: string;
  purpose: "any" | "maskable";
};

export type WebManifest = {
  id: string;
  name: string;
  short_name: string;
  description: string;
  lang: string;
  dir: "ltr";
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
  shortcuts: { name: string; url: string }[];
};

export function webManifest(locale: AppLocale, strings: ManifestStrings): WebManifest {
  return {
    // One identity across the three locales. Without it the id defaults to
    // the manifest URL, and installing from /zh-TW after /en would have left
    // two Offerfys in the launcher.
    id: "/",
    name: strings.name,
    short_name: strings.shortName,
    description: strings.description,
    lang: locale,
    // All three locales are left-to-right; Chinese is not an exception.
    dir: "ltr",
    start_url: localePath(PWA_START_PATH, locale),
    // The whole origin, not `/{locale}`: switching language inside the
    // installed app must not hand the tab back to the browser.
    scope: "/",
    display: "standalone",
    // The splash screen, which has no dark variant to offer -- so the light
    // paper in both themes. The in-page `theme-color` meta does follow the
    // theme; see the `viewport` export in app/[locale]/layout.tsx.
    background_color: THEME_COLOR_LIGHT,
    theme_color: THEME_COLOR_LIGHT,
    icons: [
      { src: PWA_ICON_PATHS.any192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: PWA_ICON_PATHS.any512, sizes: "512x512", type: "image/png", purpose: "any" },
      // Android crops to a shape of its choosing inside the centre 80%, so
      // this one is the same mark drawn small on a full-bleed field. A single
      // icon declaring `purpose: "any maskable"` would have been cropped into
      // its own frame.
      {
        src: PWA_ICON_PATHS.maskable512,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: strings.shortcuts.jobs, url: localePath("/jobs", locale) },
      { name: strings.shortcuts.start, url: localePath("/new", locale) },
    ],
  };
}
