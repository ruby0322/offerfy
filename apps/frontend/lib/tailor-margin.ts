/**
 * When the tailor pass is drawn in the margin of the resume, and what it points at.
 *
 * The margin is not a second home for the review. It is what a finished run leaves
 * on the page, in the one view with room for it, for as long as it is still the
 * thing that just happened. Three rules, and all of them are subtractive:
 *
 * **Only for a finished tailor run.** The owner is the run row, not the transcript:
 * `TailorRunView.mode === "done"`. This matters because the two tools the margin
 * reads are not the tailor's alone -- `role_card.ts`'s chat agent is told it may call
 * `map_jd_requirements` and `propose_resume_actions` too, so a thread scan sees a
 * plain chat turn that proposed an edit and cannot tell it from a pass. A `running`
 * run has the progress overlay and no cards yet; `stale` means the worker died
 * mid-pass and `failed` means it broke, and neither should leave annotations on a
 * document whose review never finished.
 *
 * **Only with the panel collapsed.** Collapsed is the editor's default -- the resume
 * owns the window and the conversation is a thin layer over it (see
 * `editor-collapse.ts`) -- and it is the only shape with empty page beside the paper
 * to put cards in. With the panel open the thread is already on screen and the
 * review belongs in it; drawing both would be the same requirements twice, side by
 * side, disagreeing about which copy to act on.
 *
 * **Only until the person speaks again.** The cards annotate a document the next
 * turn may rewrite, and a margin that outlived its run would point at lines that
 * have moved. The assistant's own closing sentence does NOT end it -- that sentence
 * is part of the same pass -- but the next thing the person says does.
 */

import { parseToolPayload } from "./chat-tools";
import {
  MAP_REQUIREMENTS_TOOL,
  PROPOSE_ACTIONS_TOOL,
  parseActionList,
  parseRequirementMap,
  type TailorAction,
  type TailorActionList,
  type TailorRequirementMap,
  type TailorReviewItem,
} from "./tailor-actions";
import type { TailorRunMode } from "./tailor-run";

/** As much of a message as this needs; `ChatMessage` satisfies it. */
export type MarginMessage = { role: string; content: string };

export type MarginPass = {
  map: TailorRequirementMap;
  /** Null while the suggestions are still coming: the table draws on its own. */
  list: TailorActionList | null;
};

/**
 * The pass the margin should draw, or null for "draw nothing".
 *
 * Read backwards from the end of the thread, because the question is about what
 * happened last rather than about what the thread contains. A user message ends the
 * search: anything older than that belongs to a conversation that has moved on. A
 * table with no list yet still counts, so the margin appears with the table and
 * fills in rather than popping in complete a few seconds later.
 *
 * `runRows` is the run's `message_count` -- how many chat rows existed when the pass
 * finished -- and it is what keeps a later chat turn's own `propose_resume_actions`
 * out of the margin. A row at or past that index was written after the run, so it is
 * the chat agent's suggestion rather than the pass's, however much it looks the same.
 * Null when the snapshot carried no count (an older API), where the mode gate alone
 * is the guard.
 */
export function liveMarginPass(
  messages: readonly MarginMessage[],
  runRows?: number | null,
): MarginPass | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role === "user") return null;
    if (message.role !== "tool") continue;
    const payload = parseToolPayload(message.content);
    if (!payload) continue;
    if (payload.name !== PROPOSE_ACTIONS_TOOL && payload.name !== MAP_REQUIREMENTS_TOOL) {
      continue;
    }
    // Written after the run finished: not this pass's, so not the margin's.
    if (typeof runRows === "number" && i >= runRows) return null;

    if (payload.name === PROPOSE_ACTIONS_TOOL) {
      const list = parseActionList(payload);
      return list === null ? null : tableBefore(messages, i, list);
    }
    // The table, with no list after it anywhere above: the run is still writing.
    if (payload.name === MAP_REQUIREMENTS_TOOL) {
      const map = parseRequirementMap(payload);
      return map === null ? null : { map, list: null };
    }
  }
  return null;
}

/**
 * The requirement table a suggestion list answers: the nearest one above it in the
 * same turn. The same join `pairTailorCards` makes, read from the other end, so the
 * margin and the thread's own card can never pair differently.
 */
function tableBefore(
  messages: readonly MarginMessage[],
  from: number,
  list: TailorActionList,
): MarginPass | null {
  for (let i = from - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role === "user") return null;
    if (message.role !== "tool") continue;
    const payload = parseToolPayload(message.content);
    if (!payload) continue;
    // Another list first means this one is the second of a turn, which
    // `pairTailorCards` leaves standalone. Nothing to pair it with.
    if (payload.name === PROPOSE_ACTIONS_TOOL) return null;
    if (payload.name !== MAP_REQUIREMENTS_TOOL) continue;
    const map = parseRequirementMap(payload);
    return map === null ? null : { map, list };
  }
  return null;
}

/**
 * Whether the margin is drawn at all.
 *
 * `runMode` is the gate the rest of this module exists to serve: only a run that
 * reached `done` has a finished review to show. `narrow` is a phone: there is no
 * margin beside an A4 page at 390px, and the collapsed view there is already the
 * resume plus a composer.
 */
export function marginShown(state: {
  collapsed: boolean;
  narrow: boolean;
  runMode: TailorRunMode | undefined;
  pass: MarginPass | null;
}): boolean {
  return (
    state.collapsed && !state.narrow && state.runMode === "done" && state.pass !== null
  );
}

/**
 * The verbatim phrases one card points at.
 *
 * Both sources are already in the data: the table's own `resumeQuote` -- the line
 * the model found when it judged the requirement -- and the `before` of every
 * rewrite attached to it, which is by definition text that is in the document right
 * now. Deduplicated, because a rewrite usually quotes the line the table named.
 */
export function marginQuotes(item: TailorReviewItem): string[] {
  const out: string[] = [];
  const push = (text: string | null | undefined) => {
    if (text && !out.includes(text)) out.push(text);
  };
  push(item.requirement?.resumeQuote);
  for (const action of item.actions) push(action.before);
  return out;
}

/** What a just-applied rewrite put on the page, for the band that marks it. */
export function appliedQuotes(action: TailorAction): string[] {
  return action.after === null ? [] : [action.after];
}
