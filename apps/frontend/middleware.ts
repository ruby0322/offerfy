import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { prefersMarkdown } from "./lib/agent-markdown";
import {
  isWwwHost,
  localeCasePath,
  localeRedirectPath,
} from "./lib/canonical-url";
import { SITE_URL } from "./lib/seo";

const intlMiddleware = createMiddleware(routing);

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/agent-markdown" || pathname === "/llms.txt") {
    return NextResponse.next();
  }
  if (prefersMarkdown(request.headers.get("accept"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/agent-markdown";
    url.search = "";
    const headers = new Headers(request.headers);
    headers.set("x-offerfy-markdown-path", pathname);
    return NextResponse.rewrite(url, { request: { headers } });
  }

  // Every redirect below is 308, not 307: they are permanent, and the whole
  // point is that Googlebot stops re-asking. See lib/canonical-url.ts.
  if (isWwwHost(request.headers.get("host"))) {
    return NextResponse.redirect(
      new URL(`${pathname}${request.nextUrl.search}`, SITE_URL),
      308,
    );
  }

  const localised = localeCasePath(pathname) ?? localeRedirectPath(pathname);
  if (localised) {
    const url = request.nextUrl.clone();
    url.pathname = localised;
    return NextResponse.redirect(url, 308);
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: [
    "/((?!api|trpc|_next|_vercel|icon(?:/|$)|apple-icon(?:/|$)|.*\\..*).*)",
    "/blog/rss.xml",
    // Any single segment, not the three locales spelled out: the first
    // matcher skips anything with a dot in it, so a miscased `/zh-tw/blog/
    // rss.xml` would never reach the middleware to be redirected.
    "/:locale/blog/rss.xml",
  ],
};
