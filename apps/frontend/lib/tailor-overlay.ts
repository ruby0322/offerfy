/**
 * The tailor pass as the collapsed editor draws it, over the resume.
 *
 * `TailorRunCard` is the same run inside the chat panel: a titled block with
 * four rows, an employer link and a hint. This is the band of space the
 * collapsed view has for it, and the difference is not only size.
 *
 * **A chain, not a list.** A tailor pass is four fixed stages in a fixed
 * order -- read the resume, read the posting, match one against the other,
 * propose changes -- and that order is the whole explanation of what the
 * thing is doing. Four rows with ticks say how many; four nodes on a rail say
 * *which, and what it is between*. Nothing here is a percentage: four steps
 * is too few for a bar to mean anything, and the import's bar exists only
 * because its plan is a different length every time.
 *
 * **The role is in the card.** The import's card has nothing to name -- it is
 * your own document. This one is tailoring for a particular posting, which is
 * the only reason the pass exists, so the employer and the role are the line
 * under the title rather than something to go and look up.
 */

import {
  TAILOR_STEPS,
  type TailorRunJob,
  type TailorRunMode,
  type TailorRunView,
  type TailorStepKey,
  type TailorStepStatus,
} from "@/lib/tailor-run";
import type { WatchedKind } from "@/lib/use-watched-finish";

/**
 * The rail leaving a node.
 *
 * - `done` once the node AFTER it has started, which is what makes the solid
 *   run reach the stage in flight rather than stop one short of it.
 * - `active` while this node is the one working: the segment it is working
 *   *towards* is the one that moves.
 * - `pending` otherwise, which includes every segment of a pass that stopped
 *   early -- a skipped stage must not be joined by a solid rail to the one
 *   before it, or a pass that did two stages looks like a pass that did four.
 */
export type TailorLinkStatus = "done" | "active" | "pending";

export type TailorOverlayNode = {
  key: TailorStepKey;
  status: TailorStepStatus;
  /** The rail out of this node, or null for the last one. */
  linkAfter: TailorLinkStatus | null;
};

export type TailorOverlayView = {
  mode: TailorRunMode;
  nodes: TailorOverlayNode[];
  /** The stage in flight, for the sentence under the rail. Null once over. */
  activeKey: TailorStepKey | null;
  doneCount: number;
  totalCount: number;
  /**
   * Changes exactly once per stage, so the sentence plays its entrance when
   * the pass moves and holds still for the thirty-odd seconds in between.
   * Keyed on the snapshot instead, it would re-enter on every frame the
   * stream delivers.
   */
  stageKey: string;
  job: TailorRunJob | null;
  jobId: string | null;
  error: string | null;
  /**
   * `thread` is the finished pass's: its result is a list of suggestions in
   * the conversation, so the card's job at the end is to be the way there.
   * `retry` is for the two broken endings. A running pass offers nothing --
   * there is nothing to do but let it finish.
   */
  action: "retry" | "thread" | null;
  /** Everything but a running pass, which owns the resume while it works. */
  dismissible: boolean;
};

function linkAfter(
  here: TailorStepStatus,
  next: TailorStepStatus | undefined,
): TailorLinkStatus | null {
  if (next === undefined) return null;
  if (next === "done" || next === "active") return "done";
  if (here === "active") return "active";
  return "pending";
}

export function toTailorOverlayView(view: TailorRunView): TailorOverlayView {
  const nodes: TailorOverlayNode[] = view.steps.map((step, index) => ({
    key: step.key,
    status: step.status,
    linkAfter: linkAfter(step.status, view.steps[index + 1]?.status),
  }));
  const active = nodes.find((node) => node.status === "active");
  const activeKey = active ? active.key : null;
  return {
    mode: view.mode,
    nodes,
    activeKey,
    doneCount: view.doneCount,
    totalCount: view.totalCount,
    stageKey: `${view.mode}:${activeKey ?? "none"}`,
    job: view.job,
    jobId: view.jobId,
    error: view.error,
    action: view.mode === "done" ? "thread" : view.mode === "running" ? null : "retry",
    dismissible: view.mode !== "running",
  };
}

/**
 * Whether the collapsed view draws this run at all.
 *
 * Every mode but `done` draws unconditionally -- a pass in flight, a dead
 * one and a broken one all need saying. `done` draws only to the mount that
 * watched it happen, because the server answers every later visit with the
 * last pass's row and a tailor resume is opened again and again.
 */
export function tailorOverlayShows(
  mode: TailorRunMode | undefined,
  watchedFinish: boolean,
): boolean {
  if (!mode) return false;
  if (mode === "done") return watchedFinish;
  return true;
}

/**
 * The run's mode in the vocabulary `useWatchedFinish` takes.
 *
 * `stale` is live, not other: a pass whose worker died is reaped by nothing,
 * so the row still says `running` underneath and a retry can carry it to a
 * real finish from there. `failed` is not -- a finish reached from a failure
 * is a retry's finish, and that retry's own `running` already covers it.
 */
export function tailorWatchedKind(mode: TailorRunMode | undefined): WatchedKind {
  if (mode === "done") return "finish";
  if (mode === "running" || mode === "stale") return "live";
  return "other";
}

/** The four, for a caller that needs the order without a snapshot. */
export const TAILOR_OVERLAY_STEPS = TAILOR_STEPS;
