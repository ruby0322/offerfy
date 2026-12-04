import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo";

/** `offerfy.cc` — the one host the site is canonical on. */
export const CANONICAL_HOST = new URL(SITE_URL).host;

const LOCALE_PREFIX = new RegExp(`^/(?:${routing.locales.join("|")})(?:/|$)`);

const LOCALE_CASING = new Map(
  routing.locales.map((locale) => [locale.toLowerCase(), locale]),
);

/**
 * Is this `Host` header the `www.` copy of the site?
 *
 * www.offerfy.cc served a complete 200 copy of every page -- same content,
 * same ~63k URLs, a second host for a crawler to spend itself on. The
 * canonical tags pointed at the apex, so Google was deduplicating rather than
 * indexing it twice, but deduplication still costs the fetch.
 *
 * The header rather than the request URL, because behind the ingress and the
 * nginx load balancer the URL Next sees is an internal one while `Host` is
 * forwarded intact (`proxy_set_header Host $host`).
 */
export function isWwwHost(hostHeader: string | null): boolean {
  const host = (hostHeader ?? "").toLowerCase().split(":")[0];
  return host === `www.${CANONICAL_HOST}`;
}

/**
 * The same locale segment in the casing we actually serve, or null if the
 * first segment is already canonical or is not a locale at all.
 *
 * `/zh-tw` used to 404. next-intl matches its locales case-sensitively, so a
 * lowercase prefix was not a locale to it, fell through to
 * `localeRedirectPath` below, and 308'd to `/en/zh-tw` -- a path with no page
 * behind it. `zh-tw` is the form a person types and the form half the web
 * writes a language tag in (BCP 47 says the subtag case is not significant),
 * so it has to arrive somewhere.
 *
 * A redirect rather than serving both casings: one canonical URL per page is
 * the whole reason the other two redirects in this file exist.
 */
export function localeCasePath(pathname: string): string | null {
  const segments = pathname.split("/");
  const first = segments[1] ?? "";
  const canonical = LOCALE_CASING.get(first.toLowerCase());
  if (!canonical || canonical === first) return null;
  segments[1] = canonical;
  return segments.join("/");
}

/**
 * Where an unprefixed path should permanently redirect to, or null if it
 * already names a locale and belongs to next-intl.
 *
 * next-intl answers these itself with a 307, which tells a crawler the URL is
 * fine and to keep asking. It did: Googlebot spent 48 of a measured 551 daily
 * requests re-fetching /jobs/<id> with no locale, and `/` was a 307 too --
 * which is also what makes Search Console report "page with redirect" when
 * you inspect the bare domain.
 *
 * The target is the one next-intl would have chosen. `localeDetection` is off
 * and `localePrefix` is "always", so neither the cookie nor Accept-Language
 * enters into it: an unprefixed path always resolves to the default locale.
 *
 * A trailing slash is dropped on the way. This is belt and braces rather than
 * a saving: Next normalises `/jobs/` to `/jobs` with its own 308 before the
 * middleware ever sees it, so the two-hop chain stays two hops. It matters if
 * that ever stops being true.
 */
export function localeRedirectPath(pathname: string): string | null {
  if (LOCALE_PREFIX.test(pathname)) return null;
  const rest = pathname.length > 1 ? pathname.replace(/\/+$/, "") : "";
  return `/${routing.defaultLocale}${rest}`;
}
