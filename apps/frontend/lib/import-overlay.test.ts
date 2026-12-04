import assert from "node:assert/strict";
import test from "node:test";

import type { ImportSnapshot, ImportStepStatus } from "./import-progress";
import { RENDER_CHECK_KEY, toImportView } from "./import-progress";
import {
  importOverlayShows,
  importStageKey,
  toImportOverlayView,
  type ImportOverlayView,
} from "./import-overlay";

function step(
  key: string,
  status: ImportStepStatus,
  label = key,
  detail: string | null = null,
) {
  return { key, label, status, detail };
}

const d = (key: string) => step(key, "done");
const act = (key: string) => step(key, "active");
const pend = (key: string) => step(key, "pending");
const skip = (key: string) => step(key, "skipped");

function snap(overrides: Partial<ImportSnapshot> = {}): ImportSnapshot {
  return {
    import_id: "import-1",
    status: "running",
    version: 1,
    applied: 0,
    source_hash: "h-start",
    steps: [],
    error: null,
    started_at: "2026-12-04T00:00:00+00:00",
    stale: false,
    ...overrides,
  };
}

/** The overlay view for a snapshot, through the card's reducer as the shell does. */
function overlay(overrides: Partial<ImportSnapshot> = {}): ImportOverlayView {
  return toImportOverlayView(toImportView(snap(overrides)));
}

test("no plan yet means an indeterminate bar, not a 0% one", () => {
  // The first twenty-odd seconds of every import: the agent is reading the
  // uploaded file and has declared nothing. A determinate bar at 0 here is what
  // read as a hung page.
  const v = overlay({ status: "running", steps: [] });
  assert.equal(v.indeterminate, true);
  assert.equal(v.settledFraction, 0);
  assert.deepEqual(v.stage, { kind: "reading" });
  assert.equal(v.stageKey, "reading");
});

test("the two fractions bracket the step in flight", () => {
  const v = overlay({ status: "running", steps: [d("a"), d("b"), act("c"), pend("d")] });
  assert.equal(v.indeterminate, false);
  // Two of four finished, and the band from there to 3/4 is the step being
  // worked on. Nothing counts a step in flight as progress.
  assert.equal(v.settledFraction, 0.5);
  assert.equal(v.activeFraction, 0.75);
  assert.equal(v.doneCount, 2);
  assert.equal(v.totalCount, 4);
});

test("with nothing in flight the two fractions meet", () => {
  const v = overlay({ status: "running", steps: [d("a"), pend("b")] });
  assert.equal(v.settledFraction, 0.5);
  assert.equal(v.activeFraction, 0.5);
});

test("a finished run is a full bar even if its step rows disagree", () => {
  // `finish()` writes `done` and marks the unreached steps `skipped` in one
  // commit, but a frame sampled mid-commit must not draw a part-full bar under
  // the words "imported 2 sections".
  const v = overlay({ status: "done", steps: [d("a"), d("b"), pend("c"), pend("d")] });
  assert.equal(v.phase, "done");
  assert.equal(v.settledFraction, 1);
  assert.equal(v.activeFraction, 1);
});

test("skipped steps count as settled, so a short run still reaches the end", () => {
  const v = overlay({ status: "failed", steps: [d("a"), skip("b"), skip("c"), skip("d")] });
  assert.equal(v.settledFraction, 1);
});

test("the stage names the active step in the agent's own words", () => {
  const v = overlay({
    status: "running",
    steps: [d("a"), step("work", "active", "Writing your work experience")],
  });
  assert.deepEqual(v.stage, {
    kind: "step",
    stepKey: "work",
    label: "Writing your work experience",
    unlabelled: false,
  });
  assert.equal(v.stageKey, "step:work");
});

test("an unlabelled step is flagged rather than rendered blank", () => {
  const v = overlay({ status: "running", steps: [step("x", "active", "")] });
  assert.deepEqual(v.stage, { kind: "step", stepKey: "x", label: "", unlabelled: true });
});

test("the render check is its own stage, and repairing is a different line", () => {
  const checking = overlay({
    status: "running",
    steps: [d("a"), step(RENDER_CHECK_KEY, "active", "")],
  });
  assert.deepEqual(checking.stage, { kind: "renderCheck", repairing: false });
  assert.equal(checking.stageKey, "render:check");

  const repairing = overlay({
    status: "running",
    steps: [d("a"), step(RENDER_CHECK_KEY, "active", "", "repairing")],
  });
  assert.deepEqual(repairing.stage, { kind: "renderCheck", repairing: true });
  // A different key, so the line animates in: it is a different sentence even
  // though it is the same step.
  assert.notEqual(repairing.stageKey, checking.stageKey);
});

test("a run that is over names no stage", () => {
  for (const status of ["done", "failed"] as const) {
    const v = overlay({ status, steps: [d("a"), act("b")] });
    assert.equal(v.stage, null, status);
    assert.equal(v.stageKey, "");
  }
  const stale = overlay({ status: "running", stale: true, steps: [act("b")] });
  assert.equal(stale.phase, "stale");
  assert.equal(stale.stage, null);
});

test("the stage key is stable across snapshots that change nothing else", () => {
  // The stream delivers two or three frames a second. The label's entrance is
  // keyed on this, so a key that moved per frame would strobe it.
  const a = overlay({ version: 7, applied: 2, steps: [d("a"), act("b")] });
  const b = overlay({ version: 8, applied: 2, steps: [d("a"), act("b")] });
  assert.equal(a.stageKey, b.stageKey);
});

test("importStageKey takes null", () => {
  assert.equal(importStageKey(null), "");
});

test("each phase offers the one button that fits it", () => {
  assert.equal(overlay({ status: "running" }).action, null);
  assert.equal(overlay({ status: "done" }).action, null);
  assert.equal(overlay({ status: "failed" }).action, "retry");
  assert.equal(overlay({ status: "running", stale: true }).action, "resume");
});

test("only a run that is over may be put away", () => {
  // A live run holds the composer shut and owns the resume's source. Letting
  // the reader hide the one thing that says so is the original bug again.
  assert.equal(overlay({ status: "running" }).dismissible, false);
  assert.equal(overlay({ status: "done" }).dismissible, false);
  assert.equal(overlay({ status: "failed" }).dismissible, true);
  assert.equal(overlay({ status: "running", stale: true }).dismissible, true);
});

test("the error code travels, never the text", () => {
  const v = overlay({ status: "failed", error: "upload_missing" });
  assert.equal(v.error, "upload_missing");
});

test("live, unfinished and failed runs all show; a finished one only while it is news", () => {
  assert.equal(importOverlayShows("running", false), true);
  assert.equal(importOverlayShows("stale", false), true);
  assert.equal(importOverlayShows("failed", false), true);
  // `getImport` answers every future mount with the last run's snapshot, so a
  // resume imported weeks ago opens on `done`. Showing that would pin a
  // congratulation over the preview for ever.
  assert.equal(importOverlayShows("done", false), false);
  assert.equal(importOverlayShows("done", true), true);
  // No run at all -- a resume made from the blank template.
  assert.equal(importOverlayShows(undefined, true), false);
});
