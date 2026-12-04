"use client";

/**
 * The timing half of the full view's import overlay. The shape it renders from
 * is `lib/import-overlay.ts`; this file owns the one question that cannot be
 * answered from a snapshot alone — *did this mount watch the run finish?*
 */

import { useEffect, useRef, useState } from "react";
import { IMPORT_OVERLAY_DONE_HOLD_MS } from "@/lib/import-overlay";
import type { ImportView } from "@/lib/import-progress";

/**
 * True while the finished state is still news: this mount saw the run cross from
 * `running` (or `stale`) into `done`, less than `IMPORT_OVERLAY_DONE_HOLD_MS`
 * ago.
 *
 * **It has to be a transition and not just a phase.** `getImport` answers every
 * future mount with the last run's snapshot, so a resume imported weeks ago
 * opens on `done` — and congratulating its owner on every visit is exactly the
 * artifact `importOverlayShows` refuses to draw.
 *
 * Two effects rather than one, and the split is load-bearing. The first watches
 * the phase and only ever *starts* a hold; the second owns the clock and is
 * keyed on the hold itself. Folded together, React's development double-invoke
 * left the hold up for the rest of the session: the second pass saw its own
 * `prevPhase` write, decided nothing had happened, and returned without
 * re-arming the timer the first pass's cleanup had just cleared.
 *
 * Nothing here ends a hold early. A hold that is still up when the next run
 * starts cannot be seen — `importOverlayShows` consults this for the `done`
 * phase alone — and if that run finishes too, "show the finish" is the right
 * answer anyway.
 */
export function useWatchedImportFinish(phase: ImportView["mode"] | undefined): boolean {
  const prevPhase = useRef<ImportView["mode"] | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  // Named, not inlined: these are this hook's two edges with the outside world
  // (a phase crossing, a clock expiring) rather than state being nudged
  // mid-render.
  const hold = () => setHolding(true);
  const release = () => setHolding(false);

  useEffect(() => {
    const was = prevPhase.current;
    prevPhase.current = phase;
    if (phase !== "done") return;
    // `stale` counts: a run the server had given up on can still come back and
    // finish, and that is a finish worth showing. `undefined` does not -- that
    // is a mount opening onto a run that was already over.
    if (was === "running" || was === "stale") hold();
  }, [phase]);

  useEffect(() => {
    if (!holding) return;
    const handle = window.setTimeout(release, IMPORT_OVERLAY_DONE_HOLD_MS);
    return () => window.clearTimeout(handle);
  }, [holding]);

  return holding;
}
