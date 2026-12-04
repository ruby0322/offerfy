"use client";

/**
 * Did THIS mount watch a run finish?
 *
 * Both of the editor's long runs -- an import and a tailor pass -- answer
 * every future mount with the last run's snapshot. A resume imported weeks
 * ago opens on `done`, and a tailor opened a second time opens on `done`
 * too. Congratulating their owner on every visit is the artifact; the fix in
 * both cases is to draw the finish only to the mount that saw it happen.
 *
 * So the question is about a TRANSITION, not a phase, and that is the whole
 * of what this file owns. Each caller maps its own vocabulary onto the three
 * kinds below, which keeps both arguments primitive -- an options object or a
 * predicate would be a new value every render and would re-arm the effect on
 * each one.
 */

import { useEffect, useRef, useState } from "react";

/**
 * - `live`: the run is going, or could still come back (a stale import does).
 * - `finish`: the state worth announcing, reached from `live`.
 * - `other`: anything else, including a failure and "no run at all". A hold
 *   never starts from here, which is what makes a fresh mount onto an old
 *   `done` row silent.
 */
export type WatchedKind = "live" | "finish" | "other";

/**
 * True from the moment `kind` crosses `live` -> `finish` until `holdMs` has
 * passed, or forever when `holdMs` is null.
 *
 * **Two effects rather than one, and the split is load-bearing.** The first
 * watches the kind and only ever *starts* a hold; the second owns the clock
 * and is keyed on the hold itself. Folded together, React's development
 * double-invoke left the hold up for the rest of the session: the second pass
 * saw its own `prev` write, decided nothing had happened, and returned
 * without re-arming the timer the first pass's cleanup had just cleared.
 *
 * Nothing here ends a hold early, and a second run starting does not clear
 * one. Both callers consult this for their finished phase alone, so a hold
 * that is still up cannot be seen -- and if that run finishes too, "show the
 * finish" is the right answer anyway.
 *
 * `holdMs: null` is for a finish that points somewhere else rather than
 * explaining itself. The tailor's does: its result is a list of suggestions
 * in the thread, so the card is the only route to them and a timer would take
 * that route away while the reader was still reading the sentence above it.
 */
export function useWatchedFinish(kind: WatchedKind, holdMs: number | null): boolean {
  const prev = useRef<WatchedKind | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  // Named, not inlined: these are this hook's two edges with the outside
  // world (a kind crossing, a clock expiring) rather than state being nudged
  // mid-render.
  const hold = () => setHolding(true);
  const release = () => setHolding(false);

  useEffect(() => {
    const was = prev.current;
    prev.current = kind;
    if (kind !== "finish") return;
    if (was === "live") hold();
  }, [kind]);

  useEffect(() => {
    if (!holding || holdMs === null) return;
    const handle = window.setTimeout(release, holdMs);
    return () => window.clearTimeout(handle);
  }, [holding, holdMs]);

  return holding;
}
