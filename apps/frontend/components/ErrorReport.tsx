"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

/**
 * What a reader sees when the page has thrown in their browser, and the one
 * place the error itself is written down.
 *
 * Without this, Next draws "Application error: a client-side exception has
 * occurred" and puts the real message in the console -- which on a phone is
 * unreachable, so every report arrives as that one sentence and the only way
 * to find the cause is to guess it or reproduce it. Twice now that has cost a
 * whole session. The report below is the fix: the message, the stack and the
 * build the browser was running, in a box with a copy button.
 *
 * **The build id is the load-bearing field.** A deploy swaps `.next`
 * wholesale, so a client that was already open goes on asking for chunks that
 * no longer exist and crashes for reasons that have nothing to do with the
 * code. A report whose build id is not the one currently deployed is that
 * case, and says so in one glance.
 *
 * Every string is a prop: this renders under `app/[locale]/error.tsx`, where
 * next-intl is available, and under `app/global-error.tsx`, where the whole
 * root layout -- the provider with it -- is what failed.
 */

export type ErrorReportLabels = {
  title: string;
  lead: string;
  retry: string;
  copy: string;
  copied: string;
  home: string;
};

/**
 * The build this browser is running, read back from the script tags.
 *
 * Next serves a handful of files under `/_next/static/<buildId>/`, beside the
 * content-addressed `chunks`, `media` and `css` directories -- so the build id
 * is the one path segment there that is none of those. Null when the markup
 * does not happen to carry one, which is not worth a second mechanism.
 */
function buildId(): string | null {
  const known = new Set(["chunks", "media", "css"]);
  for (const script of document.querySelectorAll<HTMLScriptElement>("script[src]")) {
    const match = /\/_next\/static\/([^/]+)\//.exec(script.src);
    if (match && !known.has(match[1])) return match[1];
  }
  return null;
}

function buildReport(error: Error & { digest?: string }): string {
  return [
    `message: ${error.message || "(none)"}`,
    error.digest ? `digest:  ${error.digest}` : null,
    `build:   ${buildId() ?? "(unknown)"}`,
    `url:     ${window.location.href}`,
    `when:    ${new Date().toISOString()}`,
    `ua:      ${navigator.userAgent}`,
    "",
    // Capped: a React stack runs to hundreds of frames and the top of it is
    // where the answer is. The console still has the whole thing for anyone
    // who can reach a console.
    (error.stack || "(no stack)").split("\n").slice(0, 24).join("\n"),
  ]
    .filter((line) => line !== null)
    .join("\n");
}

export default function ErrorReport({
  error,
  reset,
  labels,
  homeHref = "/",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  labels: ErrorReportLabels;
  homeHref?: string;
}) {
  const [copied, setCopied] = useState(false);

  // `location`, `navigator` and the script tags are client-only, and this
  // component renders on the server too when the throw happened there. So the
  // report is read as an external value rather than set from an effect: the
  // server snapshot is empty, the client's is the report, and React swaps
  // them on hydration with no cascading render and no mismatch warning.
  //
  // The snapshot has to be referentially stable or React re-renders forever,
  // and `new Date()` inside it guarantees it would not be -- hence the cache,
  // keyed on the error so a second throw builds a second report.
  const cached = useRef<{ error: unknown; report: string } | null>(null);
  const subscribe = useCallback(() => () => {}, []);
  const snapshot = useCallback(() => {
    if (cached.current?.error !== error) {
      cached.current = { error, report: buildReport(error) };
    }
    return cached.current.report;
  }, [error]);
  const report = useSyncExternalStore(subscribe, snapshot, () => "");

  // The console is still where this belongs for anyone who has one open --
  // React logs the throw itself, but not the build id beside it.
  useEffect(() => {
    if (report) console.error("[offerfy] client error\n" + report);
  }, [report]);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      // Clipboard access is refused outside a secure context and in some
      // in-app browsers. The text is on screen and selectable either way,
      // so this fails quietly rather than raising a second error over the
      // first one.
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 px-5 py-10">
      <div>
        <h1 className="font-display text-xl tracking-tight text-foreground">{labels.title}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{labels.lead}</p>
      </div>
      {/* Selectable, and wrapping rather than scrolling sideways: on a phone a
          horizontal scroller inside a stack is how half the stack goes
          unread, and this box exists to be read off a phone. */}
      <pre className="max-h-[45vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-rule bg-sheet px-3 py-2.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
        {report}
      </pre>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => void onCopy()}>
          {copied ? labels.copied : labels.copy}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={reset}>
          {labels.retry}
        </Button>
        <Button type="button" size="sm" variant="outline" asChild>
          <a href={homeHref}>{labels.home}</a>
        </Button>
      </div>
    </main>
  );
}
