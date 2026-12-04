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
  pairTailorCards,
  parseRequirementMap,
  type TailorAction,
  type TailorActionList,
  type TailorRequirementMap,
  type TailorReviewItem,
} from "./tailor-actions";

/** As much of a message as this needs; `ChatMessage` satisfies it. */
export type MarginMessage = { id?: string; role: string; content: string };

export type MarginPass = {
  map: TailorRequirementMap;
  /** Null while the suggestions are still coming: the table draws on its own. */
  list: TailorActionList | null;
};

/**
 * The pass the margin should draw, or null for "draw nothing".
 *
 * **The suggestions are joined on by `pairTailorCards`, the same function the
 * thread uses.** This used to re-derive the join by walking back from the newest
 * suggestion list to the table above it, and that was wrong in a way only a real
 * run showed: it answered "draw nothing" for every shape it did not expect -- a
 * list still streaming in, a list the parser rejected, a second list correcting the
 * first -- so the cards appeared with the table and then vanished the moment the
 * suggestions arrived. The thread never had that bug, because pairing failure
 * there just leaves the table's card on screen. Asking the thread's own pairing is
 * both shorter and the only way the two can agree, which was the point.
 *
 * What is left here is the question `pairTailorCards` does not answer: *which*
 * table. The newest one, read backwards from the end of the thread, because this
 * is about what happened last rather than about what the thread contains. A user
 * message ends the search -- anything older belongs to a conversation that has
 * moved on. A table whose list has not landed yet draws on its own, so the margin
 * appears with the table and fills in rather than popping in complete later.
 */
export function liveMarginPass(messages: readonly MarginMessage[]): MarginPass | null {
  const { merged } = pairTailorCards(messages);
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role === "user") return null;
    if (message.role !== "tool") continue;
    const payload = parseToolPayload(message.content);
    if (!payload || payload.name !== MAP_REQUIREMENTS_TOOL) continue;
    // A row that does not parse as a table is not one; keep looking rather than
    // blanking a good pass behind it.
    const map = parseRequirementMap(payload);
    if (map === null) continue;
    return { map, list: (message.id ? merged.get(message.id) : undefined) ?? null };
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
