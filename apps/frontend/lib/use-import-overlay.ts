"use client";

/**
 * The timing half of the full view's import overlay. The shape it renders
 * from is `lib/import-overlay.ts`; this file answers the one question that
 * cannot come from a snapshot -- *did this mount watch the run finish?* --
 * by naming the import's phases in the vocabulary `useWatchedFinish` takes.
 */

import { IMPORT_OVERLAY_DONE_HOLD_MS } from "@/lib/import-overlay";
import { useWatchedFinish, type WatchedKind } from "@/lib/use-watched-finish";
import type { ImportView } from "@/lib/import-progress";

/**
 * True while the finished state is still news: this mount saw the run cross
 * from `running` (or `stale`) into `done`, less than
 * `IMPORT_OVERLAY_DONE_HOLD_MS` ago.
 *
 * `stale` counts as live: a run the server had given up on can still come
 * back and finish, and that is a finish worth showing. `undefined` does not
 * -- that is a mount opening onto a run that was already over, which is what
 * `getImport` hands every later visit.
 *
 * The hold expires on a timer here, unlike the tailor's: an import that has
 * finished has put the resume on screen behind this card, so the card has
 * nothing left to offer and getting out of the way is the whole of what it
 * owes the reader.
 */
export function useWatchedImportFinish(phase: ImportView["mode"] | undefined): boolean {
  const kind: WatchedKind =
    phase === "done" ? "finish" : phase === "running" || phase === "stale" ? "live" : "other";
  return useWatchedFinish(kind, IMPORT_OVERLAY_DONE_HOLD_MS);
}
