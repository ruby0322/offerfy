"use client";

import { useEffect } from "react";

/**
 * Registers public/sw.js, in production only.
 *
 * Not in `next dev`: the worker caches everything under `/_next/static`
 * cache-first, which is sound against a real build -- those URLs carry a
 * content hash or the build id -- and wrong against the dev server, where a
 * chunk's contents change behind a stable URL on every edit. A worker left
 * installed from a dev session would then go on serving those chunks against
 * production, since the scope is the origin and localhost is not it. Verify
 * this path with `next build && next start`, never with `next dev`.
 *
 * Deferred to `load` so the install never competes with the first paint.
 */
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      // Failure is not worth reporting: no offline page and no asset cache is
      // exactly the site as it was before any of this existed.
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    };

    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
