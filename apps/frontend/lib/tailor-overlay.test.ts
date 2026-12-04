import assert from "node:assert/strict";
import test from "node:test";

import { toTailorRunView, type TailorRunJob, type TailorRunSnapshot } from "./tailor-run";
import {
  tailorOverlayShows,
  tailorWatchedKind,
  toTailorOverlayView,
  type TailorLinkStatus,
} from "./tailor-overlay";

const job: TailorRunJob = {
  job_id: "job-1",
  title: "資深後端工程師",
  company: "Offerfy",
  location: "台北",
  is_active: true,
};

function snap(overrides: Partial<TailorRunSnapshot> = {}): TailorRunSnapshot {
  return {
    run_id: "run-1",
    status: "running",
    phase: null,
    error: null,
    version: 1,
    stale: false,
    created_at: "2026-12-04T00:00:00+00:00",
    job_id: "job-1",
    job,
    source_hash: null,
    ...overrides,
  };
}

const view = (overrides: Partial<TailorRunSnapshot> = {}) =>
  toTailorOverlayView(toTailorRunView(snap(overrides)));

const statuses = (o: ReturnType<typeof view>) => o.nodes.map((n) => n.status);
const links = (o: ReturnType<typeof view>): (TailorLinkStatus | null)[] =>
  o.nodes.map((n) => n.linkAfter);

test("the four stages come through in order", () => {
  assert.deepEqual(
    view().nodes.map((n) => n.key),
    ["read_resume", "read_job", "mapping", "proposing"],
  );
});

test("the last node has no rail leaving it", () => {
  assert.equal(view({ phase: "mapping" }).nodes[3].linkAfter, null);
});

test("the rail out of the working stage is the one in motion", () => {
  const o = view({ phase: "mapping" });
  assert.deepEqual(statuses(o), ["done", "done", "active", "pending"]);
  // Solid as far as the stage in flight, moving out of it, nothing after.
  assert.deepEqual(links(o), ["done", "done", "active", null]);
  assert.equal(o.activeKey, "mapping");
});

test("the first stage working leaves no solid rail behind it", () => {
  const o = view({ phase: "read_resume" });
  assert.deepEqual(links(o), ["active", "pending", "pending", null]);
  assert.equal(o.doneCount, 0);
});

test("the last stage working still has nothing to move towards", () => {
  const o = view({ phase: "proposing" });
  assert.deepEqual(statuses(o), ["done", "done", "done", "active"]);
  assert.deepEqual(links(o), ["done", "done", "done", null]);
});

test("a pass that stopped early does not draw a solid rail over the gap", () => {
  const o = view({ status: "done", phase: "read_job" });
  assert.deepEqual(statuses(o), ["done", "done", "skipped", "skipped"]);
  // Solid into the stage it reached, then nothing: two ticks must not read
  // as four.
  assert.deepEqual(links(o), ["done", "pending", "pending", null]);
  assert.equal(o.activeKey, null);
});

test("a pass that did all four is solid end to end", () => {
  const o = view({ status: "done", phase: "proposing" });
  assert.deepEqual(statuses(o), ["done", "done", "done", "done"]);
  assert.deepEqual(links(o), ["done", "done", "done", null]);
  assert.equal(o.doneCount, 4);
  assert.equal(o.totalCount, 4);
});

test("the stage key changes once per stage, not once per frame", () => {
  assert.equal(view({ phase: "mapping" }).stageKey, view({ phase: "mapping", version: 9 }).stageKey);
  assert.notEqual(view({ phase: "mapping" }).stageKey, view({ phase: "proposing" }).stageKey);
});

test("a finished pass points at the thread, where its suggestions are", () => {
  assert.equal(view({ status: "done", phase: "proposing" }).action, "thread");
});

test("both broken endings offer a retry, and a working pass offers nothing", () => {
  assert.equal(view({ status: "failed", error: "boom" }).action, "retry");
  assert.equal(view({ stale: true }).action, "retry");
  assert.equal(view({ phase: "mapping" }).action, null);
});

test("a stale row outranks the running status underneath it", () => {
  const o = view({ stale: true, phase: "mapping" });
  assert.equal(o.mode, "stale");
  assert.equal(o.activeKey, null, "a dead pass has nothing in flight");
});

test("a working pass cannot be dismissed; every ending can", () => {
  assert.equal(view({ phase: "mapping" }).dismissible, false);
  assert.equal(view({ status: "done", phase: "proposing" }).dismissible, true);
  assert.equal(view({ status: "failed" }).dismissible, true);
  assert.equal(view({ stale: true }).dismissible, true);
});

test("the posting rides along, so the card can say what it is tailoring for", () => {
  const o = view({ phase: "mapping" });
  assert.equal(o.job?.company, "Offerfy");
  assert.equal(o.jobId, "job-1");
});

test("a tailor made from the editor's own dialog has no posting to name", () => {
  const o = view({ job: null, job_id: null });
  assert.equal(o.job, null);
  assert.equal(o.jobId, null);
});

test("a finish is drawn only to the mount that watched it happen", () => {
  assert.equal(tailorOverlayShows("done", true), true);
  assert.equal(tailorOverlayShows("done", false), false, "reopening a tailor must be silent");
  assert.equal(tailorOverlayShows("running", false), true);
  assert.equal(tailorOverlayShows("stale", false), true);
  assert.equal(tailorOverlayShows("failed", false), true);
  assert.equal(tailorOverlayShows(undefined, true), false);
});

test("stale counts as live, so a retry that lands still reads as a finish", () => {
  assert.equal(tailorWatchedKind("running"), "live");
  assert.equal(tailorWatchedKind("stale"), "live");
  assert.equal(tailorWatchedKind("done"), "finish");
  assert.equal(tailorWatchedKind("failed"), "other");
  assert.equal(tailorWatchedKind(undefined), "other");
});
