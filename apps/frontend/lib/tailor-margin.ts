/**
 * When the tailor pass is drawn in the margin of the resume, and what it points at.
 *
 * The margin is not a second home for the review. It is what a suggested change
 * leaves on the page, in the one view with room for it, for as long as it is still
 * the thing that just happened.
 *
 * **Whoever proposed it.** A tailor pass and an ordinary chat turn both end the same
 * way -- a diff with "apply" under it -- and `role_card.ts` tells the chat agent it
 * may call these two tools for exactly that reason. Gating this on
 * `TailorRunView.mode === "done"` was tried and is wrong: it hid the chat's own
 * suggestions, which are the same offer in the same words. If a diff asks the reader
 * whether to apply it, it can be a card.
 *
 * Two rules, then, and both are subtractive:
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
 */
export function liveMarginPass(messages: readonly MarginMessage[]): MarginPass | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role === "user") return null;
    if (message.role !== "tool") continue;
    const payload = parseToolPayload(message.content);
    if (!payload) continue;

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
 * `narrow` is a phone: there is no margin beside an A4 page at 390px, and the
 * collapsed view there is already the resume plus a composer.
 */
export function marginShown(state: {
  collapsed: boolean;
  narrow: boolean;
  pass: MarginPass | null;
}): boolean {
  return state.collapsed && !state.narrow && state.pass !== null;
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
