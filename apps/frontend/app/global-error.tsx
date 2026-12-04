"use client";

import ErrorReport from "@/components/ErrorReport";
import "./[locale]/globals.css";

/**
 * The last net: a throw in the root layout itself, which takes next-intl's
 * provider and the theme with it.
 *
 * So it owns its own `<html>` and `<body>` -- Next renders this one *instead
 * of* the root layout, not inside it -- and its words are English literals
 * rather than messages, because reaching for a translation here is reaching
 * through the thing that just failed. `app/[locale]/error.tsx` is the one
 * almost every reader sees.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="bg-background">
        <ErrorReport
          error={error}
          reset={reset}
          labels={{
            title: "Something broke",
            lead: "This page threw in your browser. Copy the report below and send it to us.",
            retry: "Try again",
            copy: "Copy report",
            copied: "Copied",
            home: "Home",
          }}
        />
      </body>
    </html>
  );
}
