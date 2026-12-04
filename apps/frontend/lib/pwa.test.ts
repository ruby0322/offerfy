import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { routing } from "../i18n/routing";
import {
  OFFLINE_PATH,
  PWA_ICON_PATHS,
  PWA_START_PATH,
  manifestPath,
  webManifest,
} from "./pwa";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const strings = {
  name: "Offerfy",
  shortName: "Offerfy",
  description: "Open roles, straight from their own boards.",
  shortcuts: { jobs: "Jobs", start: "Start a resume" },
};

/**
 * Every URL in the manifest is locale-prefixed, because `localePrefix` is
 * `always`: an unprefixed `start_url` of `/dashboard` is a 308, and an
 * installed app whose launch is a redirect loses the standalone window in
 * some browsers before it ever paints.
 */
test("every manifest URL is prefixed with its own locale", () => {
  for (const locale of routing.locales) {
    const manifest = webManifest(locale, strings);
    assert.equal(manifest.start_url, `/${locale}${PWA_START_PATH}`);
    assert.equal(manifest.lang, locale);
    for (const shortcut of manifest.shortcuts) {
      assert.ok(
        shortcut.url.startsWith(`/${locale}/`),
        `${locale}: shortcut ${shortcut.url} is not in this locale`,
      );
    }
    assert.equal(manifestPath(locale), `/${locale}/manifest.webmanifest`);
  }
});

/**
 * One installed app, three descriptions of it. A per-locale `id` -- which is
 * what you get by leaving `id` out, since it then defaults to the manifest's
 * own URL -- puts a second Offerfy in the launcher the first time someone
 * opens the site in another language.
 */
test("the three locales are one app, scoped to the whole origin", () => {
  const ids = new Set(routing.locales.map((locale) => webManifest(locale, strings).id));
  assert.deepEqual([...ids], ["/"]);
  for (const locale of routing.locales) {
    assert.equal(webManifest(locale, strings).scope, "/");
  }
});

/**
 * Chrome refuses to install an app whose declared icons it cannot fetch, and
 * it says so only in a devtools panel nobody is looking at. Each `src` is a
 * route handler, so a renamed folder is a broken install with a green build.
 */
test("every declared icon has a route to serve it", () => {
  const manifest = webManifest(routing.defaultLocale, strings);
  const declared = manifest.icons.map((icon) => icon.src);
  assert.deepEqual([...declared].sort(), Object.values(PWA_ICON_PATHS).toSorted());
  for (const src of declared) {
    assert.ok(
      existsSync(resolve(root, `app${src}/route.tsx`)),
      `no route handler for ${src}`,
    );
  }
});

/**
 * Android crops a maskable icon; it does not crop an `any` one. Declaring the
 * two purposes on a single entry gets the frame of the un-cropped mark cut
 * into a circle, which is the exact artefact the separate drawing exists to
 * avoid -- and it is only visible on a device.
 */
test("maskable and any are separate icons, never one entry claiming both", () => {
  const { icons } = webManifest(routing.defaultLocale, strings);
  const purposes = icons.map((icon) => icon.purpose);
  assert.deepEqual(purposes.toSorted(), ["any", "any", "maskable"]);
  const maskable = icons.filter((icon) => icon.purpose === "maskable");
  assert.equal(maskable.length, 1);
  assert.equal(maskable[0].sizes, "512x512");
  // 192 and 512 both, not one of them: 192 is what Android's launcher asks
  // for and 512 is what the install prompt and the splash screen use.
  const any = icons.filter((icon) => icon.purpose === "any").map((icon) => icon.sizes);
  assert.deepEqual(any.toSorted(), ["192x192", "512x512"]);
});

test("the offline fallback is a page in every locale", () => {
  assert.ok(existsSync(resolve(root, `app/[locale]${OFFLINE_PATH}/page.tsx`)));
});

const sw = readFileSync(resolve(root, "public/sw.js"), "utf8");

/**
 * The worker cannot import i18n/routing.ts, so it carries its own copy of the
 * locale list. A locale added to the routing and not here has no offline page
 * precached and silently falls back to English -- or, if the default is the
 * one that moves, to nothing at all.
 */
test("the service worker's locale list matches the routing", () => {
  const match = sw.match(/const LOCALES = (\[[^\]]*\]);/);
  assert.ok(match, "LOCALES literal not found in public/sw.js");
  assert.deepEqual(JSON.parse(match[1].replaceAll("'", '"')), [...routing.locales]);
  const fallback = sw.match(/const DEFAULT_LOCALE = "([^"]+)";/);
  assert.ok(fallback);
  assert.equal(fallback[1], routing.defaultLocale);
});

/**
 * The two rules that keep the worker from breaking the site rather than
 * helping it: /api is never served from a cache, and the only prefix read
 * cache-first is the one whose URLs carry a build id or a content hash.
 * Everything else -- every HTML document above all -- goes to the network,
 * because a kept document outlives the `.next` its chunk URLs point into.
 */
test("the service worker caches only immutable assets, and never the API", () => {
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)\) return;/);
  const prefixes = [...sw.matchAll(/startsWith\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual(prefixes.toSorted(), ["/_next/static/", "/api/"]);
  // Three `cache.put`s: the offline documents, their build assets, and
  // assetFirst. Nothing else is ever written to a cache.
  assert.equal([...sw.matchAll(/cache\.put\(/g)].length, 3);
  assert.match(sw, new RegExp(`\\/\\$\\{locale\\}${OFFLINE_PATH}`));
});

/**
 * Comments stripped: the rules below are about what ships, and the prose that
 * explains them necessarily names the wrong way of writing them.
 */
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const layout = stripComments(readFileSync(resolve(root, "app/[locale]/layout.tsx"), "utf8"));
const themeMeta = stripComments(readFileSync(resolve(root, "components/ThemeColorMeta.tsx"), "utf8"));

/**
 * One `theme-color`, moved by the theme the reader actually has.
 *
 * The obvious spelling -- a pair keyed on `prefers-color-scheme` -- is wrong
 * in this app and looks right in every tutorial, so it is worth a test.
 * ThemeProvider sets `defaultTheme="light"`, so a dark-OS reader who has
 * never opened the picker is served a light page; the media-keyed pair put a
 * near-black address bar above it. Verified in all four states (OS light and
 * dark, picker unset, dark and system) before this was written.
 */
test("theme-color is a single value that follows the picker, not the OS", () => {
  assert.match(layout, /themeColor: THEME_COLOR_LIGHT,/);
  assert.doesNotMatch(layout, /prefers-color-scheme/);
  // Inside ThemeProvider, or useTheme has no provider to read.
  assert.match(layout, /<ThemeProvider>\s*<ThemeColorMeta \/>/);
  assert.match(themeMeta, /THEME_COLOR_DARK/);
  assert.match(themeMeta, /THEME_COLOR_LIGHT/);
});
