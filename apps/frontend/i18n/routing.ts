import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "zh-TW", "zh-CN"],
  defaultLocale: "en",
  localePrefix: "always",
  localeDetection: false,
  localeCookie: {
    name: "offerfy_locale",
  },
  // No `Link: <...>; rel="alternate"; hreflang=...` response header.
  //
  // Two reasons. It contradicted the page: the header named
  // `https://offerfy.cc/` as x-default while the HTML named
  // `https://offerfy.cc/en`, and `/` is itself a redirect. And it is emitted
  // for every path the middleware touches, including the ~21k job postings,
  // which now deliberately declare a single canonical locale and no hreflang
  // set (see canonicalLocale in lib/seo.ts) -- the header would have gone on
  // advertising the three copies the HTML had stopped offering.
  //
  // Nothing is lost: every page we actually translate still emits the full
  // hreflang set as <link> tags from its own metadata, which is the form
  // Google documents first.
  alternateLinks: false,
});

export type AppLocale = (typeof routing.locales)[number];
