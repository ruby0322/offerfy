import { routing, type AppLocale } from "@/i18n/routing";
import { SITE_URL } from "@/lib/seo";

/**
 * robots.txt, hand-built rather than through Next's `app/robots.ts`.
 *
 * The only reason is the response header. A metadata route is served with
 * `cache-control: public, max-age=0, must-revalidate`, which tells Googlebot
 * it may not keep a copy -- and it didn't: 85 of a measured 551 daily
 * Googlebot requests, 15% of everything the site gets, were re-fetches of
 * this file. A route handler can say how long it is good for; a metadata
 * route cannot.
 */

/**
 * Rendered per request, so the Cache-Control above is the one that ships.
 *
 * Next replaces a PRERENDERED route's cache-control with
 * `public, max-age=0, must-revalidate` -- the very header this file exists to
 * get rid of -- and nothing in here would otherwise make it dynamic. A
 * dynamic route handler keeps the headers it returns, which is why
 * /jobs-sitemap.xml serves `max-age=3600` in production today. The body is a
 * kilobyte of string joins; per-request is free.
 */
export const dynamic = "force-dynamic";

const DISALLOW_PATHS = [
  "/admin",
  "/dashboard",
  "/editor",
  "/login",
  "/api",
  // Both are one signed-in person's own page, so there is nothing here for a
  // crawler to index -- /plan also sets robots: noindex in its own metadata,
  // which is the half that holds if someone links to it.
  "/plan",
  "/settings",
  "/create",
  "/upload",
  "/new",
  "/agent-markdown",
  // The service worker's offline fallback. It is a real page, and it is
  // furniture: it says nothing about Offerfy to anyone arriving from a
  // search. It also sets robots: noindex in its own metadata, which is the
  // half that holds if someone links to it.
  "/offline",
] as const;

function withLocales(path: string): string[] {
  return routing.locales.map((locale: AppLocale) => `/${locale}${path}`);
}

export function robotsTxt(): string {
  const disallow = [
    // The bare paths as well as the locale-prefixed ones. /api/* is not
    // locale-prefixed -- the middleware excludes it -- so listing only
    // /en/api left the real thing crawlable, including the OpenAPI
    // document the backend serves at /api/openapi.json.
    ...DISALLOW_PATHS,
    ...DISALLOW_PATHS.flatMap(withLocales),
    // Every URL carrying a query string. The boards accept free
    // combinations of company/country/function/seniority/city/remote, so
    // the crawlable filter space is combinatorial: GPTBot and
    // PerplexityBot between them walked 13,269 *distinct* board URLs in 30
    // minutes -- nearly one per request, so no cache can ever hit -- at
    // ~10 backend calls each, which is what took the API down on
    // 2026-11-15.
    //
    // Safe because nothing we want indexed carries a query string:
    // sitemap.xml lists the static pages, the boards and the employer
    // hubs, jobs-sitemap.xml shards ~21k postings, and all of them are
    // clean paths. The bare boards (/jobs, /jobs/internships), every
    // employer hub page and every posting stay crawlable; only the
    // filtered permutations are refused.
    "/*?",
  ];
  const lines = ["User-Agent: *", "Allow: /"];
  for (const path of disallow) lines.push(`Disallow: ${path}`);
  lines.push("");
  lines.push(`Sitemap: ${SITE_URL}/sitemap.xml`);
  lines.push(`Sitemap: ${SITE_URL}/jobs-sitemap.xml`);
  return `${lines.join("\n")}\n`;
}

export function GET() {
  return new Response(robotsTxt(), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      // Six hours. Google's own parser caps what it will keep at 24h, and a
      // shorter window than that is only worth paying for if these rules
      // change often. They don't.
      "Cache-Control": "public, max-age=21600",
    },
  });
}
