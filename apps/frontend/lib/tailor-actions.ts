/**
 * The requirement table and the suggestion list, as the transcript reads
 * them.
 *
 * Both arrive as ordinary tool traces (`app/services/tailor_tools.py`), so
 * they are already persisted, already excluded from what the model re-reads,
 * and already in `GET /messages` -- nothing here needed a column or a new
 * message role. This module is the reader, plus the one piece of real logic:
 * deciding whether a suggestion can still be applied to the document as it
 * stands right now.
 *
 * That question cannot be answered from the chat row. The row is immutable
 * JSON written when the model proposed the change, and the server's
 * `occurrences` describes the draft at that moment -- which may be several
 * edits ago. So the state is recomputed from the live source on every render,
 * and the server's flags are used only to explain *why* something was never
 * appliable in the first place.
 */

import { parseToolPayload, type ToolPayload } from "./chat-tools";

export const MAP_REQUIREMENTS_TOOL = "map_jd_requirements";
export const PROPOSE_ACTIONS_TOOL = "propose_resume_actions";

/**
 * `off_resume` is the one that is not about the document.
 *
 * Availability, how long someone can commit, start date, notice period, visa,
 * salary expectation, willingness to travel: postings ask for these, and no
 * resume states them. Filed under `not_in_resume` they become gaps, the
 * coverage rule in `propose_resume_actions` then obliges the model to answer
 * every gap with a change, and the change it writes is "補上可投入的時程" --
 * telling someone their resume is missing a line that no resume has. This
 * status is how such a row gets asked about instead of written up.
 */
export const REQUIREMENT_STATUSES = [
  "in_resume",
  "partly_in_resume",
  "not_in_resume",
  "off_resume",
  "unclear",
] as const;

export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number];

export type TailorRequirement = {
  requirement: string;
  status: RequirementStatus;
  /** The phrase from the resume, kept only when the server found it there. */
  resumeQuote: string | null;
  note: string | null;
};

export type TailorRequirementMap = {
  items: TailorRequirement[];
  total: number;
  counts: Record<RequirementStatus, number>;
};

/**
 * Which shape a suggestion is.
 *
 * `edit` carries a before/after pair and gets an apply button. `open` carries
 * neither, because the resume had nothing to rewrite or what to write depends
 * on something only the person knows -- a gap in the requirement table is
 * exactly that case, so this shape is what lets the list answer every gap
 * instead of skipping the ones that mattered most.
 */
export type TailorActionKind = "edit" | "open";

export type TailorAction = {
  id: string;
  kind: TailorActionKind;
  title: string;
  where: string | null;
  requirement: string | null;
  why: string | null;
  /** Null on an `open` suggestion. */
  before: string | null;
  after: string | null;
  /**
   * Replies the person can send in one tap, in their own words.
   *
   * Optional, and empty on most `edit` items by design: a concrete rewrite
   * already has an apply button, so these only earn their place where there
   * is nothing to apply.
   */
  asks: string[];
  /** The server's verdict against the draft at proposal time. */
  appliable: boolean;
  reason: string | null;
};

/**
 * What a card may do on the person's behalf. Supplied by the editor shell,
 * absent in read-only transcripts (the admin viewer), which is how a card
 * knows to draw no buttons at all.
 *
 * It lives here rather than beside one of the two renderers because both of
 * them take it, and a type owned by one component that the other has to
 * import is how a cycle starts.
 */
export type TailorCardActions = {
  /** A write is refused right now: a run owns the source, or a turn is live. */
  disabled: boolean;
  /**
   * Takes the whole next document, like `onRestoreEdit`, plus the suggestion it
   * came from. The document alone is enough to save it; the action is what lets
   * the caller say WHERE it landed -- `action.after` is the text now on the page,
   * which is what the preview's just-written band is matched against.
   */
  onApply: (next: string, action: TailorAction) => void;
  /** Hand the suggestion to the agent instead, quoting it in full. */
  onAsk: (action: TailorAction) => void;
  /**
   * Send one of the person's own canned replies as an ordinary turn.
   *
   * The action comes with it so the question can be quoted above the reply:
   * `我有用 AI 工具輔助開發，可以寫進去` does not say which of nine points it
   * answers, and the card that asked is a tool row the model never sees again.
   */
  onSend: (text: string, action: TailorAction) => void;
  /**
   * Park this suggestion's question on the composer and put the caret after it,
   * so the answer is theirs to write.
   *
   * The canned replies only cover answers that can be guessed. The model used
   * to reach for the rest by writing a placeholder ask -- a template like
   * `「我主要用過哪些工具（請告訴我）」`, which tapping would have SENT, asking
   * it its own question in the person's name. `_ask_is_sayable` now drops
   * those on the way out, and this is what takes their place: the question
   * travels in as a quote, the words after it are the person's own.
   */
  onQuote: (action: TailorAction) => void;
};

export type TailorActionList = {
  items: TailorAction[];
  total: number;
  appliable: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function resultOf(payload: ToolPayload | null, name: string): Record<string, unknown> | null {
  if (!payload || payload.name !== name) return null;
  const result = asRecord(payload.result);
  if (!result || result.ok !== true) return null;
  return result;
}

/**
 * The requirement table, or null for anything that is not one.
 *
 * Null rather than a partial table on a shape this build does not recognise:
 * the alternative is rendering raw JSON at someone, which is the discipline
 * `parseTemplateSwitchPayload` already follows.
 */
export function parseRequirementMap(payload: ToolPayload | null): TailorRequirementMap | null {
  const result = resultOf(payload, MAP_REQUIREMENTS_TOOL);
  if (!result || !Array.isArray(result.items)) return null;

  const items: TailorRequirement[] = [];
  for (const raw of result.items) {
    const row = asRecord(raw);
    if (!row) continue;
    const requirement = asText(row.requirement);
    const status = row.status;
    if (!requirement || typeof status !== "string") continue;
    if (!(REQUIREMENT_STATUSES as readonly string[]).includes(status)) continue;
    items.push({
      requirement,
      status: status as RequirementStatus,
      // A quote the server could not find in the resume is dropped here
      // rather than shown with a caveat. The row's own claim is about the
      // posting and stands on its own; a quote we cannot stand behind is the
      // one part that would be a fabrication.
      resumeQuote: row.resume_quote_found === true ? asText(row.resume_quote) : null,
      note: asText(row.note),
    });
  }
  if (items.length === 0) return null;

  const counts = REQUIREMENT_STATUSES.reduce(
    (acc, status) => {
      acc[status] = items.filter((item) => item.status === status).length;
      return acc;
    },
    {} as Record<RequirementStatus, number>,
  );
  return { items, total: items.length, counts };
}

/** The suggestion list, or null for anything that is not one. */
export function parseActionList(payload: ToolPayload | null): TailorActionList | null {
  const result = resultOf(payload, PROPOSE_ACTIONS_TOOL);
  if (!result || !Array.isArray(result.items)) return null;

  const items: TailorAction[] = [];
  for (const raw of result.items) {
    const row = asRecord(raw);
    if (!row) continue;
    const title = asText(row.title);
    if (!title) continue;
    const before = asText(row.before);
    const after = asText(row.after);
    // Trust the server's `kind` where it sent one, and fall back to the pair
    // so a frontend ahead of the API still renders both shapes.
    const kind: TailorActionKind =
      row.kind === "open" || row.kind === "edit"
        ? row.kind
        : before !== null && after !== null
          ? "edit"
          : "open";
    // Half a pair is dropped server-side; this is the belt-and-braces for a
    // payload that predates that, since an edit card with no anchor would
    // render an apply button that cannot work.
    if (kind === "edit" && (before === null || after === null)) continue;
    items.push({
      id: asText(row.id) ?? `a${items.length + 1}`,
      kind,
      title,
      where: asText(row.where),
      requirement: asText(row.requirement),
      why: asText(row.why),
      before,
      after,
      asks: Array.isArray(row.asks)
        ? row.asks.filter((a): a is string => typeof a === "string" && a.length > 0)
        : [],
      appliable: row.appliable === true,
      reason: asText(row.reason),
    });
  }
  if (items.length === 0) return null;
  return {
    items,
    total: items.length,
    appliable: items.filter((item) => item.appliable).length,
  };
}

export type ApplyState = "appliable" | "applied" | "ambiguous" | "missing" | "noop";

function starts(haystack: string, needle: string): number[] {
  if (!needle) return [];
  const out: number[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return out;
    out.push(at);
    from = at + needle.length;
  }
}

/**
 * Where `before` still sits in `source` as something this change could
 * replace -- that is, every occurrence that is not already *inside* an
 * occurrence of `after`.
 *
 * That containment test is the whole trick, and it is what makes one rule
 * cover both shapes a suggestion takes:
 *
 * - **Adding** to a line puts `before` inside `after`
 *   (`"Built the API"` -> `"Built the API serving 2M/day"`). Once applied,
 *   the only `before` left in the document is the one inside the new text,
 *   so it is contained, so nothing is free: already applied. Without this
 *   test `before` still being present reads as not-applied, the button stays,
 *   and a second click appends the clause twice.
 * - **Removing** from a line puts `after` inside `before`. An `after`
 *   occurrence then cannot contain the longer `before`, so the containment
 *   test is simply false and every occurrence is free -- which is right,
 *   because an applied removal leaves no `before` at all. A rule that masked
 *   `after` out first would delete the very text it was trying to count, and
 *   report a removal as applied before anyone used it.
 */
function freeStarts(source: string, before: string, after: string): number[] {
  const afterStarts = starts(source, after);
  return starts(source, before).filter(
    (at) =>
      !afterStarts.some((from) => from <= at && at + before.length <= from + after.length),
  );
}

/**
 * Whether this suggestion can still be applied to `source` -- or already has
 * been.
 *
 * The obvious rule, "`before` is gone and `after` is there, so it was
 * applied", is wrong in the commonest case this feature produces. A
 * suggestion that *adds* a clause has `before` nested inside `after`:
 *
 *     before: "Built the payments API"
 *     after:  "Built the payments API serving 2M requests/day"
 *
 * After applying, `before` is still in the document, so that rule reports
 * not-applied, the button stays, and a second click appends the clause twice.
 * The mirror case -- a suggestion that removes text, so `after` is a
 * substring of `before` -- reports applied before it was ever used, and the
 * button disappears.
 *
 * `freeStarts` is what covers both: it asks whether any `before` survives
 * that is not already inside an `after`. Exact matching throughout, with no
 * whitespace normalisation -- both strings came from `typst_source` and are
 * compared against it, so normalising would add a class of mismatch rather
 * than remove one.
 */
export function applyState(source: string, before: string, after: string): ApplyState {
  if (!before || before === after) return "noop";
  const free = freeStarts(source, before, after);
  if (free.length === 1) return "appliable";
  if (free.length > 1) return "ambiguous";
  // Nothing left to replace. Either the change is in (an `after` is there,
  // which for an empty `after` means the text is simply gone), or the
  // document moved under the suggestion and it can no longer be placed.
  return source.includes(after) ? "applied" : "missing";
}

/**
 * The document with this suggestion applied, or null when it cannot be.
 *
 * Only ever replaces a single occurrence, and only when that occurrence is
 * unambiguous -- `applyState` is the gate, and this repeats the check rather
 * than trusting a caller to have run it, because the cost of being wrong is
 * someone's resume.
 */
export function applyAction(source: string, before: string, after: string): string | null {
  const free = freeStarts(source, before, after);
  // The gate is repeated rather than trusted to a caller, because the cost of
  // being wrong here is someone's resume.
  if (!before || before === after || free.length !== 1) return null;
  const at = free[0];
  return source.slice(0, at) + after + source.slice(at + before.length);
}

/**
 * Which ways in one suggestion offers: the canned replies, the question as a
 * quote, the agent, the rewrite.
 *
 * Here rather than in a renderer because this is exactly where the two views
 * drifted. The margin drew a suggestion's affordances in an either/or chain and
 * the canned replies came first, so a requirement the model answered with a
 * question AND a concrete rewrite showed the question and swallowed the diff --
 * an apply button it had already done the work to earn, unreachable in the view
 * most people read the pass in. The thread drew both all along. Nothing about
 * the answer depends on which view is asking, so it is computed once, where a
 * test can hold it.
 *
 * `asks` and `rewrite` are simply what the model sent. The other two are the
 * fallbacks, and both are about having somewhere to go: the quote is offered
 * wherever there is a question to answer in the person's own words, and the
 * agent only where the card would otherwise have no door at all.
 */
export type TailorAffordances = {
  /** The replies to draw, in the model's order; empty for none. */
  asks: string[];
  /** Offer to park the question on the composer and let them write the answer. */
  quote: boolean;
  /** Hand the whole suggestion to the agent. The last resort, and only that. */
  agent: boolean;
  /** Draw the diff and whatever `ApplyControl` makes of it. */
  rewrite: boolean;
};

export function tailorAffordances(action: TailorAction): TailorAffordances {
  const rewrite = action.before !== null && action.after !== null;
  return {
    asks: action.asks,
    quote: action.asks.length > 0 || !rewrite,
    agent: action.asks.length === 0 && !rewrite,
    rewrite,
  };
}

/* -------------------------------------------------------------------------
 * Pairing the two cards
 *
 * The comparison and the suggestions arrive as two separate tool messages,
 * seconds apart, and used to be drawn as two separate cards. That made the
 * reader do the join: "Understanding of networking, databases, and APIs" sat
 * in a table, and the rewrite that answers it sat in a list below, and
 * nothing but the repeated requirement text tied them together. The
 * suggestions ARE the gaps in the table, so they are now drawn inside it --
 * one row per requirement, carrying its own evidence and its own button.
 *
 * `propose_resume_actions.requirement` already exists for exactly this and
 * says so in its description ("copied so the two cards line up"), so the join
 * costs no new field.
 * ---------------------------------------------------------------------- */

export type TailorPairing = {
  /** Requirement-table message id -> the suggestions drawn inside it. */
  merged: Map<string, TailorActionList>;
  /** Suggestion-list message ids already drawn above; these render nothing. */
  folded: Set<string>;
};

type PairableMessage = { id?: string; role: string; content: string };

/**
 * Which suggestion list belongs to which requirement table, across a whole
 * transcript.
 *
 * Walks in order and pairs a table with the **first** action list after it,
 * stopping at the next table or the next thing the person said. A second
 * `propose_resume_actions` in the same turn is a correction of the first (the
 * tool's reply asks for one when a `before` did not match), so it keeps its
 * own card rather than being merged in behind the one it supersedes.
 *
 * A message with no `id` cannot be addressed by the renderer, so it is left
 * unpaired rather than merged into the wrong card.
 */
export function pairTailorCards(messages: readonly PairableMessage[]): TailorPairing {
  const merged = new Map<string, TailorActionList>();
  const folded = new Set<string>();
  let pending: string | null = null;

  for (const message of messages) {
    if (message.role === "user") {
      pending = null;
      continue;
    }
    if (message.role !== "tool") continue;
    const payload = parseToolPayload(message.content);
    if (!payload) continue;
    if (payload.name === MAP_REQUIREMENTS_TOOL) {
      pending = parseRequirementMap(payload) && message.id ? message.id : null;
      continue;
    }
    if (payload.name !== PROPOSE_ACTIONS_TOOL) continue;
    if (pending === null) continue;
    const list = parseActionList(payload);
    if (!list) continue;
    merged.set(pending, list);
    if (message.id) folded.add(message.id);
    pending = null;
  }
  return { merged, folded };
}

/* -------------------------------------------------------------------------
 * Grouping one merged card
 * ---------------------------------------------------------------------- */

/**
 * The order the groups are read in, which is the order they are drawn in:
 * what is missing, then what is half there, then what only the person can
 * answer, then what the posting left vague, then suggestions that answer no
 * requirement, and last -- collapsed -- what is already fine.
 */
export const REVIEW_GROUPS = [
  "not_in_resume",
  "partly_in_resume",
  "off_resume",
  "unclear",
  "other",
  "in_resume",
] as const;

export type ReviewGroupKey = (typeof REVIEW_GROUPS)[number];

export type TailorReviewItem = {
  /** Stable within one card; used as a React key. */
  key: string;
  /**
   * What a dismissal is remembered by, across passes and across reloads.
   *
   * Not `key`, which is `req-<index>`: that is stable within one pass and
   * meaningless between two, so a stored one would hide whichever line happened
   * to land at that index next time. The requirement's own normalised words are
   * the identity of a requirement; an unpaired suggestion has no requirement, so
   * it falls back to the action id the tool row carries. See `tailor-dismissed.ts`.
   */
  dismissKey: string;
  /** The posting's own words, or an unpaired suggestion's title. */
  heading: string;
  /** Null for a suggestion that answers no row in the table. */
  requirement: TailorRequirement | null;
  /** Every suggestion that names this requirement, in the model's order. */
  actions: TailorAction[];
};

export type TailorReviewGroup = {
  key: ReviewGroupKey;
  items: TailorReviewItem[];
};

/** Loose enough to survive a space or a capital, strict enough not to merge
 *  two different requirements. */
function requirementKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * One merged card's content: the table's rows grouped by status, each row
 * carrying the suggestions that name it.
 *
 * Suggestions whose `requirement` matches no row -- and those that carry none
 * at all, which is every suggestion from an ordinary typed turn -- are not
 * dropped. They become their own group at the end, because a model that
 * proposes something outside the comparison is usually proposing the most
 * useful thing in the list.
 *
 * Empty groups are omitted, so a table with nothing missing draws one line.
 */
export function buildTailorReview(
  map: TailorRequirementMap,
  list: TailorActionList | null,
): TailorReviewGroup[] {
  const byRequirement = new Map<string, TailorAction[]>();
  const unpaired: TailorAction[] = [];
  const known = new Set(map.items.map((item) => requirementKey(item.requirement)));
  for (const action of list?.items ?? []) {
    const key = action.requirement ? requirementKey(action.requirement) : null;
    if (key === null || !known.has(key)) {
      unpaired.push(action);
      continue;
    }
    const bucket = byRequirement.get(key);
    if (bucket) bucket.push(action);
    else byRequirement.set(key, [action]);
  }

  const groups: TailorReviewGroup[] = [];
  for (const key of REVIEW_GROUPS) {
    const items: TailorReviewItem[] =
      key === "other"
        ? unpaired.map((action) => ({
            key: `action-${action.id}`,
            dismissKey: `act:${action.id}`,
            heading: action.title,
            requirement: null,
            actions: [action],
          }))
        : map.items
            .map((item, index) => ({ item, index }))
            .filter(({ item }) => item.status === key)
            .map(({ item, index }) => ({
              key: `req-${index}`,
              dismissKey: `req:${requirementKey(item.requirement)}`,
              heading: item.requirement,
              requirement: item,
              actions: byRequirement.get(requirementKey(item.requirement)) ?? [],
            }));
    if (items.length > 0) groups.push({ key, items });
  }
  return groups;
}

/**
 * How many rows are still the person's to deal with: everything the table
 * named except the ones the resume already answers.
 *
 * Counted from the table, not from the suggestions, so the number means the
 * same thing while the suggestions are still streaming in.
 */
export function openRequirementCount(map: TailorRequirementMap): number {
  return map.items.filter((item) => item.status !== "in_resume").length;
}
