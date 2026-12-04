/**
 * The import run as the **full view** needs it — the view the editor now opens
 * in, where the resume is the whole window and the chat is a thin layer over it.
 *
 * `ImportProgressCard` renders the same run inside the chat panel: a plan
 * filling in line by line, as tall as the plan is long. That card cannot be the
 * answer here. Collapsed, the panel is not on screen at all, which is exactly
 * the gap this module exists to close — an upload lands in the editor with the
 * panel collapsed, so until now a run that was rewriting the resume section by
 * section said nothing anywhere, and the page read as hung. On a phone there is
 * no panel to open either, so there it said nothing *ever*.
 *
 * What the overlay needs instead of a plan is a shape: how far along, what is
 * happening right now, and whether it is still alive. So this reducer answers
 * three things the card's view model does not:
 *
 * - **Two fractions, not one.** `settledFraction` is what is finished and
 *   `activeFraction` runs to the end of the step in flight. The bar draws the
 *   first solid and the gap between them as a moving stripe, which is the only
 *   honest way to show a 30-second step without either lying about progress or
 *   sitting dead still. Nothing here fakes a fraction: a step in flight is
 *   drawn as in flight, never counted as half done.
 * - **A stage, and a key that changes only when the stage does.** The label
 *   over the bar animates once per step, not on every snapshot — the stream
 *   delivers frames two or three times a second and a label that re-entered on
 *   each one would strobe over somebody's resume.
 * - **When the overlay belongs on screen at all.** See `importOverlayShows`.
 *
 * Pure: no React, no fetch, no DOM. The timing half lives in
 * `lib/use-import-overlay.ts`, and the words live in
 * `components/editor/ImportProgressOverlay.tsx` — the same split
 * `import-progress.ts` makes with the card, and for the same reason (the
 * render-check step's label is ours, not the server's).
 */

import type { ImportView } from "@/lib/import-progress";

/**
 * How long the finished state stays up before the overlay hands the floor back
 * to the floating note.
 *
 * It is a flourish, not a status: the bar completing and the check landing is
 * the one moment that tells someone their resume is in. Long enough to read,
 * short enough that it is gone before they reach for the composer.
 */
export const IMPORT_OVERLAY_DONE_HOLD_MS = 2800;

/** What the run is doing right now, in the one line the overlay has for it. */
export type ImportOverlayStage =
  /** No plan declared yet: the agent is still reading the uploaded file. */
  | { kind: "reading" }
  /** A declared plan step. `label` is the agent's own words for it. */
  | { kind: "step"; stepKey: string; label: string; unlabelled: boolean }
  /** The server-owned render check (see `RENDER_CHECK_KEY`). */
  | { kind: "renderCheck"; repairing: boolean };

export type ImportOverlayView = {
  phase: ImportView["mode"];
  /** Finished work, 0..1. Drawn solid. */
  settledFraction: number;
  /**
   * Finished work plus whatever is in flight, 0..1. The band between this and
   * `settledFraction` is the step being worked on — drawn as motion, not as
   * progress.
   */
  activeFraction: number;
  /** No plan yet, so there is no fraction to draw and the whole bar sweeps. */
  indeterminate: boolean;
  doneCount: number;
  totalCount: number;
  /** Null on a run that is over: the title and the error line say it instead. */
  stage: ImportOverlayStage | null;
  /** Changes exactly when `stage` names something else. `""` when there is none. */
  stageKey: string;
  error: string | null;
  /** The one button this phase offers, if any. Both call the same endpoint. */
  action: "retry" | "resume" | null;
  /**
   * Whether the reader may put this card away.
   *
   * A live run is not dismissible: it owns the resume's source while it runs
   * and the composer is shut for the duration, so hiding the one thing that
   * says why would be the original bug again. A dead one is — `import_status`
   * keeps saying `failed` until someone retries, and without this the card
   * would sit over the preview on every future visit to a resume whose owner
   * decided to carry on by hand.
   */
  dismissible: boolean;
};

function fraction(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, count / total));
}

function stageOf(view: ImportView): ImportOverlayStage | null {
  // Only a live run has a "right now". A finished, failed or stale one is
  // described by its title and its error, and naming the step it happened to
  // be on would read as still working.
  if (view.mode !== "running") return null;
  // The backend keeps one step active at a time; `find` rather than a filter so
  // a frame that briefly carries two does not blank the line.
  const active = view.steps.find((step) => step.status === "active");
  if (!active) return { kind: "reading" };
  if (active.renderCheck) return { kind: "renderCheck", repairing: active.repairing };
  return {
    kind: "step",
    stepKey: active.key,
    label: active.label,
    unlabelled: active.unlabelled,
  };
}

/**
 * A key for the stage, for the entrance animation to key off.
 *
 * The render check carries its repair state: "checking that everything
 * rendered" becoming "fixing a rendering issue" is a different sentence and
 * should enter like one, even though it is the same step.
 */
export function importStageKey(stage: ImportOverlayStage | null): string {
  if (!stage) return "";
  if (stage.kind === "reading") return "reading";
  if (stage.kind === "renderCheck") return stage.repairing ? "render:fix" : "render:check";
  return `step:${stage.stepKey}`;
}

export function toImportOverlayView(view: ImportView): ImportOverlayView {
  const total = view.totalCount;
  // `skipped` is written only by `finish()`, on the steps a run never reached,
  // so during a live run this equals `doneCount`. Counting it anyway is what
  // keeps the bar from stopping at 7/9 on a run that ended legitimately short.
  const settled = view.steps.filter(
    (step) => step.status === "done" || step.status === "skipped",
  ).length;
  const inFlight = view.steps.filter((step) => step.status === "active").length;

  const stage = stageOf(view);

  return {
    phase: view.mode,
    // A finished run is full, whatever the step rows say. `finish()` marks the
    // unreached ones skipped in the same commit that writes `done`, so the two
    // agree in practice -- but a frame that arrives mid-commit must not draw a
    // 90% bar under the words "imported 9 sections".
    settledFraction: view.mode === "done" ? 1 : fraction(settled, total),
    activeFraction: view.mode === "done" ? 1 : fraction(settled + inFlight, total),
    indeterminate: total === 0 && view.mode === "running",
    doneCount: view.doneCount,
    totalCount: total,
    stage,
    stageKey: importStageKey(stage),
    error: view.error,
    action: view.mode === "failed" ? "retry" : view.mode === "stale" ? "resume" : null,
    dismissible: view.mode === "failed" || view.mode === "stale",
  };
}

/**
 * Whether the overlay belongs over the preview for this phase.
 *
 * Three of the four phases are live business and always show:
 *
 * - **running** — the agent is rewriting the resume right now.
 * - **stale** — the server still calls the run `running` but nothing has
 *   touched it; the resume has a half-finished import and a button that
 *   resumes it.
 * - **failed** — same, plus a retry. It survives a reload because a reload
 *   straight after a failure is the common way to meet this state, and the
 *   way out of it is the button on this card.
 *
 * **done** is the exception, and the asymmetry is deliberate. `getImport`
 * answers with the last run's snapshot forever, so a resume imported last week
 * hands every future mount a finished run. Showing that would pin a
 * congratulation over the preview on every visit — the same mistake
 * `importCardIndex` exists to keep the panel's card from making. So the
 * finished state is shown only while it is news: `watchedFinish` is true for
 * `IMPORT_OVERLAY_DONE_HOLD_MS` after *this* mount saw the run cross into
 * `done`, and is false for a run that was already over when the editor opened.
 */
export function importOverlayShows(
  phase: ImportView["mode"] | undefined,
  watchedFinish: boolean,
): boolean {
  if (!phase) return false;
  if (phase === "done") return watchedFinish;
  return true;
}
