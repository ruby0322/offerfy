/*
 * Offerfy's service worker. Hand-written, and deliberately small.
 *
 * It does two things: it serves a page that says "you are offline" instead of
 * the browser's dinosaur, and it keeps the hashed build assets so a second
 * launch of the installed app is instant. It does NOT cache HTML -- with one
 * exception, the offline page itself -- and that is the load-bearing decision
 * here; see `handleNavigate` below.
 *
 * Registered from components/ServiceWorkerRegistration.tsx, in production
 * only. Served from /public, so its scope is the whole origin.
 *
 * Bump VERSION whenever this file changes, and also whenever the offline page
 * itself changes: the precached copy is taken once, at install, and nothing
 * else ever evicts it. A reworded offline page with VERSION left alone reaches
 * only people installing for the first time.
 */

const VERSION = "v1";
const SHELL_CACHE = `offerfy-shell-${VERSION}`;
const ASSET_CACHE = `offerfy-assets-${VERSION}`;

/**
 * The locales, spelled out because a worker cannot import i18n/routing.ts.
 * Keep in step with it; lib/pwa.test.ts fails if they drift.
 */
const LOCALES = ["en", "zh-TW", "zh-CN"];
const DEFAULT_LOCALE = "en";
const OFFLINE_PAGES = LOCALES.map((locale) => `/${locale}/offline`);

/** How many hashed assets to keep. A few pages' worth of chunks and fonts. */
const ASSET_CACHE_LIMIT = 80;

/**
 * The build assets an offline page names in its own HTML, so they can be
 * precached beside it. Scoped to /_next/static, where a URL's bytes never
 * change, and capped so a stray match in an inline RSC payload cannot turn
 * the install into a crawl of the build.
 */
const SUBRESOURCE = /\/_next\/static\/[A-Za-z0-9._/-]+\.(?:js|css|woff2?)/g;
const SUBRESOURCE_LIMIT = 60;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // One at a time with the failure swallowed, rather than `addAll`:
      // addAll rejects as a unit, so a single 404 -- which a web instance
      // mid-deploy will serve, since the three are rolled one by one -- would
      // leave the worker uninstalled and the offline page unreachable for
      // everyone. Two of three locales cached is worth more than none.
      const assets = new Set();
      await Promise.all(
        OFFLINE_PAGES.map(async (path) => {
          try {
            const response = await fetch(path, { cache: "reload" });
            if (!response.ok) return;
            const html = await response.clone().text();
            await cache.put(path, response);
            for (const asset of html.match(SUBRESOURCE) ?? []) assets.add(asset);
          } catch {
            /* offline during install, or that instance is mid-deploy */
          }
        }),
      );
      // The document is not enough on its own. Served from cache with its
      // chunks unreachable, the page hydrates against scripts that 404 and
      // Next replaces the whole body with its error shell -- an offline page
      // that renders "you are offline" about a third of the time, which is
      // worse than none because it looks fine in a test. Caching them here,
      // from the same build that produced the HTML, keeps the pair
      // self-consistent across later deploys as well.
      await Promise.all(
        [...assets].slice(0, SUBRESOURCE_LIMIT).map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            if (response.ok) await cache.put(url, response);
          } catch {
            /* same as above: a missing chunk is not worth failing install */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, ASSET_CACHE]);
      for (const key of await caches.keys()) {
        if (!keep.has(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Never the API. Every one of these is either per-person or a write's
  // read-back, and the backend commits after the response is sent, so a
  // cached copy would be wrong in a way nothing on the page could detect.
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigate(request, url));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(assetFirst(request));
  }
});

/**
 * Network, and the offline page if the network is gone. The response is never
 * cached, successful or not.
 *
 * Only full page loads come through here. A client-side route change fetches
 * RSC payloads with `mode: "cors"`, which falls through untouched and fails
 * offline exactly as it did before any of this existed -- so the fallback is
 * what someone sees when they open or reload the app with no network, not
 * when they tap a link inside it.
 *
 * Caching HTML here would break the site on the next deploy. A deploy swaps
 * `.next` wholesale, so the document a worker had kept would go on asking for
 * `/_next/static/<the previous BUILD_ID>/...` chunks that no longer exist: a
 * blank page, served from the reader's own disk, that no rollback reaches. It
 * would also hand back pages this site takes trouble to keep fresh -- the
 * landing page's counts are already baked at build time behind an hour of ISR,
 * and a signed-in dashboard is nobody else's business.
 */
async function handleNavigate(request, url) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(offlinePageFor(url.pathname));
    if (cached) return cached;
    return new Response("Offline", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

/**
 * Cache first, which is only safe because everything under /_next/static is
 * addressed by content or by build id: a given URL's bytes never change, so a
 * hit can never be stale. Anything outside that prefix falls through to the
 * network untouched.
 */
async function assetFirst(request) {
  // Across every cache, not just the asset one: the offline page's own chunks
  // live in the shell cache, which is never trimmed, so browsing enough to
  // evict 80 entries cannot quietly break the offline page.
  const cached = await caches.match(request);
  if (cached) return cached;
  const cache = await caches.open(ASSET_CACHE);
  const response = await fetch(request);
  // 200 only. A 206 cannot be replayed as a whole response, and an opaque
  // cross-origin 0 would be cached as an unreadable body.
  if (response.status === 200 && response.type === "basic") {
    await cache.put(request, response.clone());
    await trimCache(cache, ASSET_CACHE_LIMIT);
  }
  return response;
}

/**
 * Oldest-first eviction. `cache.keys()` resolves in insertion order, and the
 * cache name only changes when VERSION does -- so without this the chunks of
 * every build since install would accumulate forever.
 */
async function trimCache(cache, limit) {
  const keys = await cache.keys();
  if (keys.length <= limit) return;
  for (const key of keys.slice(0, keys.length - limit)) {
    await cache.delete(key);
  }
}

function offlinePageFor(pathname) {
  const first = pathname.split("/")[1] || "";
  const locale = LOCALES.find((candidate) => candidate.toLowerCase() === first.toLowerCase());
  return `/${locale ?? DEFAULT_LOCALE}/offline`;
}
