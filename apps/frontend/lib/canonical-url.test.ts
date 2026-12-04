import assert from "node:assert/strict";
import test from "node:test";
import { isWwwHost, localeCasePath, localeRedirectPath } from "./canonical-url";
import { robotsTxt } from "../app/robots.txt/route";

test("the www copy of the host is recognised, with or without a port", () => {
  assert.equal(isWwwHost("www.offerfy.cc"), true);
  assert.equal(isWwwHost("WWW.Offerfy.cc"), true);
  assert.equal(isWwwHost("www.offerfy.cc:443"), true);
  assert.equal(isWwwHost("offerfy.cc"), false);
  assert.equal(isWwwHost("offerfy.cc:3000"), false);
  // Not ours, and must never be redirected to our apex.
  assert.equal(isWwwHost("www.offerfy.cc.evil.test"), false);
  assert.equal(isWwwHost("notwww.offerfy.cc"), false);
  assert.equal(isWwwHost(null), false);
});

test("an unprefixed path redirects to the default locale", () => {
  assert.equal(localeRedirectPath("/"), "/en");
  assert.equal(localeRedirectPath("/jobs"), "/en/jobs");
  // The 48-requests-a-day case: Googlebot held unprefixed posting URLs and
  // kept re-fetching them because the answer was a 307.
  assert.equal(localeRedirectPath("/jobs/abc-123"), "/en/jobs/abc-123");
  assert.equal(localeRedirectPath("/blog/rss.xml"), "/en/blog/rss.xml");
});

// Next normalises a trailing slash with its own 308 before the middleware
// runs, so this is about what happens if that ever changes.
test("a trailing slash is dropped from the redirect target", () => {
  assert.equal(localeRedirectPath("/jobs/"), "/en/jobs");
  assert.equal(localeRedirectPath("/jobs//"), "/en/jobs");
});

test("a path that already names a locale is left to next-intl", () => {
  assert.equal(localeRedirectPath("/en"), null);
  assert.equal(localeRedirectPath("/en/jobs"), null);
  assert.equal(localeRedirectPath("/zh-TW"), null);
  assert.equal(localeRedirectPath("/zh-CN/jobs/abc"), null);
  // A locale is a whole segment: this one is not.
  assert.equal(localeRedirectPath("/english/jobs"), "/en/english/jobs");
});

// `/zh-tw` reached `/en/zh-tw`, which is a 404: next-intl's locale match is
// case-sensitive, so the lowercase prefix looked like an ordinary unprefixed
// path to localeRedirectPath.
test("a miscased locale is redirected to the casing we serve", () => {
  assert.equal(localeCasePath("/zh-tw"), "/zh-TW");
  assert.equal(localeCasePath("/ZH-TW"), "/zh-TW");
  assert.equal(localeCasePath("/Zh-Tw/jobs"), "/zh-TW/jobs");
  assert.equal(localeCasePath("/zh-cn/jobs/abc-123"), "/zh-CN/jobs/abc-123");
  assert.equal(localeCasePath("/EN"), "/en");
  assert.equal(localeCasePath("/zh-tw/blog/rss.xml"), "/zh-TW/blog/rss.xml");
  // The rest of the path is untouched, casing included: only segment one is
  // a locale, and job ids and employer slugs are case-sensitive.
  assert.equal(localeCasePath("/zh-tw/jobs/employers/Anthropic"), "/zh-TW/jobs/employers/Anthropic");
});

test("a locale already in the right casing is not redirected", () => {
  for (const path of ["/en", "/en/jobs", "/zh-TW", "/zh-CN/jobs/abc"]) {
    assert.equal(localeCasePath(path), null, path);
  }
});

test("a path whose first segment is not a locale is left to localeRedirectPath", () => {
  for (const path of ["/", "/jobs", "/zh", "/zh-TWO", "/zh-tw-jobs", "/english"]) {
    assert.equal(localeCasePath(path), null, path);
  }
});

test("robots.txt names both sitemaps and refuses query strings", () => {
  const body = robotsTxt();
  assert.match(body, /^User-Agent: \*$/m);
  assert.match(body, /^Allow: \/$/m);
  // The rule that keeps the combinatorial filter space out of the crawl
  // queue; it is what the employer hubs exist to work around.
  assert.match(body, /^Disallow: \/\*\?$/m);
  assert.match(body, /^Sitemap: https:\/\/offerfy\.cc\/sitemap\.xml$/m);
  assert.match(body, /^Sitemap: https:\/\/offerfy\.cc\/jobs-sitemap\.xml$/m);
});

test("robots.txt disallows the private paths bare as well as per locale", () => {
  const body = robotsTxt();
  for (const path of ["/admin", "/dashboard", "/api", "/settings"]) {
    assert.match(body, new RegExp(`^Disallow: ${path}$`, "m"), path);
    for (const locale of ["en", "zh-TW", "zh-CN"]) {
      assert.match(body, new RegExp(`^Disallow: /${locale}${path}$`, "m"), `${locale}${path}`);
    }
  }
});

test("robots.txt leaves the boards, the employer hubs and the postings crawlable", () => {
  const body = robotsTxt();
  const disallowed = body
    .split("\n")
    .filter((line) => line.startsWith("Disallow: "))
    .map((line) => line.slice("Disallow: ".length));
  for (const path of [
    "/en/jobs",
    "/en/jobs/internships",
    "/en/jobs/employers",
    "/en/jobs/employers/anthropic",
    "/en/jobs/employers/anthropic/roles/7",
    "/en/jobs/7d2ab7ca-07e5-42cc-8ce9-0b2dd9bf8dc1",
  ]) {
    for (const rule of disallowed) {
      if (rule === "/*?") continue; // only matches a query string
      assert.ok(!path.startsWith(rule), `${path} blocked by ${rule}`);
    }
  }
});
