/**
 * Which suggestion cards the person has put away, and how that survives a reload.
 *
 * The margin used to clear itself: a pass lived until the next thing the person
 * said, and then the column was gone whether or not they had done anything about
 * it. That made it an announcement rather than a list -- you could not answer one
 * card, ask a question, and come back to the other eight. So the pass persists
 * (see `tailor-margin.ts`) and the way out is explicit: each card is dismissed by
 * hand, and the dismissals are remembered.
 *
 * **Remembered in `localStorage`, deliberately.** A dismissal is a reading
 * position, not a fact about the resume: it says "I have dealt with this one", it
 * is worth nothing to anyone but this person on this browser, and it must not
 * become a column the API has to migrate. The same reasoning as the composer
 * draft, one shelf up -- that one is `sessionStorage` because an unsent draft dies
 * with the tab, while a worked-through list should still be worked through
 * tomorrow.
 *
 * **Keyed on the requirement's own words, not on its position.** A card's React
 * key is `req-<index>`, which is stable within one pass and meaningless across
 * two: run a second pass against a different posting and `req-3` is a different
 * line. Storing that would hide an arbitrary card. So the dismissal key is the
 * normalised requirement text (or, for a suggestion that answers no row, the
 * action's own id), and `buildTailorReview` hands it over as `dismissKey`.
 *
 * Everything here except the two storage calls is a pure function of a list and a
 * key, because that is the part worth testing.
 */

import type { TailorReviewGroup } from "./tailor-actions";

/**
 * How many dismissals are kept, newest last.
 *
 * A pass is a dozen or so cards and a resume sees a handful of passes, so this is
 * far above any real use; it is here because `localStorage` is a budget shared
 * with every other key on the origin and an append-only list is how you spend it
 * all on nothing.
 */
export const DISMISSED_CAP = 300;

export function dismissedStorageKey(resumeId: string): string {
  return `offerfy:tailor-dismissed:${resumeId}`;
}

/**
 * The stored list, or `[]` for anything that is not one.
 *
 * Tolerant on purpose: this is parsing data an older build wrote, or a hand-edited
 * value, and the honest failure is "nothing is dismissed" rather than a thrown
 * error on the render that reads it. Non-string entries are dropped rather than
 * coerced -- a `3` in there would hide nothing and match nothing.
 */
export function parseDismissed(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const out = value.filter((x): x is string => typeof x === "string" && x.length > 0);
    return out.slice(-DISMISSED_CAP);
  } catch {
    return [];
  }
}

/** With `key` dismissed: moved to the end if it was already there, and capped. */
export function addDismissed(list: readonly string[], key: string): string[] {
  if (!key) return [...list];
  // The newest dismissal has to be last whatever happened before, because that is
  // what undo reaches for.
  return [...list.filter((x) => x !== key), key].slice(-DISMISSED_CAP);
}

/** With `key` no longer dismissed. */
export function removeDismissed(list: readonly string[], key: string): string[] {
  return list.filter((x) => x !== key);
}

/**
 * The groups with the dismissed cards taken out, and a group that empties dropped
 * with them -- a heading over nothing reads as a bug, and the count beside it
 * would be a lie.
 *
 * Hands back the SAME array, and the same group objects, when no card of this pass
 * is dismissed -- which includes the ordinary case of a stored list that is all
 * keys from an earlier posting. A new identity on every render for a filter that
 * removed nothing is work for React and a lie to anything memoising on it.
 */
export function visibleGroups(
  groups: readonly TailorReviewGroup[],
  dismissed: ReadonlySet<string>,
): TailorReviewGroup[] {
  if (dismissed.size === 0) return groups as TailorReviewGroup[];
  const out: TailorReviewGroup[] = [];
  let changed = false;
  for (const group of groups) {
    const items = group.items.filter((item) => !dismissed.has(item.dismissKey));
    if (items.length === group.items.length) {
      out.push(group);
      continue;
    }
    changed = true;
    if (items.length > 0) out.push({ ...group, items });
  }
  return changed ? out : (groups as TailorReviewGroup[]);
}

/** How many of THIS pass's cards are dismissed; dismissals from another pass do not count. */
export function dismissedInPass(
  groups: readonly TailorReviewGroup[],
  dismissed: ReadonlySet<string>,
): number {
  let n = 0;
  for (const group of groups) {
    for (const item of group.items) if (dismissed.has(item.dismissKey)) n += 1;
  }
  return n;
}

/**
 * What undo brings back: the most recently dismissed card that this pass actually
 * has, or null.
 *
 * Scanning the stored order rather than the groups is the whole point -- the list
 * is in the order they were put away, so the last one in it is the one the reader
 * means by "that was a mistake". Skipping the keys this pass does not have keeps
 * the control honest: it never offers an undo that would visibly do nothing.
 */
export function undoableDismissal(
  groups: readonly TailorReviewGroup[],
  dismissed: readonly string[],
): string | null {
  const here = new Set<string>();
  for (const group of groups) for (const item of group.items) here.add(item.dismissKey);
  for (let i = dismissed.length - 1; i >= 0; i -= 1) {
    if (here.has(dismissed[i])) return dismissed[i];
  }
  return null;
}

/**
 * Read the dismissals for one resume. Every access is guarded: `localStorage` throws
 * on access in a private window with site data blocked, and a render must not.
 */
export function loadDismissed(resumeId: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    return parseDismissed(window.localStorage.getItem(dismissedStorageKey(resumeId)));
  } catch {
    return [];
  }
}

/** Write them back, removing the key entirely when nothing is dismissed. */
export function saveDismissed(resumeId: string, list: readonly string[]): void {
  if (typeof window === "undefined") return;
  try {
    const key = dismissedStorageKey(resumeId);
    if (list.length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // A full or blocked store costs the memory of this, nothing else.
  }
}
