/**
 * References: a piece of the compiled preview the person points the agent at.
 *
 * The preview is a picture with a transparent copy of its text over it (see
 * `PreviewTextLayer`), so a selection there is real text. Clicking "reference" on that
 * selection parks it on the composer as a chip, and sending the message carries it into
 * the message content itself -- not into a side channel.
 *
 * It has to be in the content because that is the only thing the model ever sees twice:
 * `sendChat` posts the message text, and `chat.py`'s history replays user and assistant
 * rows only. A reference kept beside the message would be gone by the next turn.
 *
 * The line is written in English, like `formatUserAttachmentMessage`'s `Attached file:`
 * above it, and for the same reason: it is addressed to the model. Nobody reads it in
 * that form -- `parseReferencedUserMessage` takes it back out and the bubble draws the
 * quote itself, in the reader's own language.
 */

export type ChatReference = {
  /** Stable per chip, so React keys and the remove button do not go by index. */
  id: string;
  /**
   * 1-based, as the reader counts pages -- or null when the quote did not come
   * from the preview at all.
   *
   * The second kind is a question off a suggestion card. A card can offer the
   * person canned replies to tap, but only for an answer that can be guessed;
   * the rest they have to write, and writing it in a bare composer loses what
   * it was about (tool rows are never replayed to the model, so it has no
   * memory of having asked). Carrying the question in as a chip is the same
   * move as a preview selection -- the quote travels inside the message -- so
   * it is the same type rather than a parallel one.
   */
  page: number | null;
  /** One line, already normalized and clipped. */
  text: string;
};

/**
 * Longest quote carried into a message. A selection is a pointer, not the payload --
 * the model is holding the whole document already -- and an unbounded one would push
 * the turn's real question off the top of a phone screen.
 */
export const REFERENCE_MAX_CHARS = 280;

/** How many chips the composer will hold. Past this the oldest is dropped. */
export const REFERENCE_MAX_COUNT = 5;

const PREVIEW_LINE = /^Referring to the preview \(page (\d+)\): "(.*)"$/;
const SUGGESTION_LINE = /^Referring to your suggestion: "(.*)"$/;

/** Collapses a selection to the one line that goes in the message; "" if it is blank. */
export function normalizeReferenceText(value: string): string {
  // Every line of the text layer is its own absolutely positioned span, so a selection
  // across a few of them arrives with newlines the typesetter put there, not the author:
  // they mark where the line wrapped and carry no meaning. U+00A0 and the CJK ideographic
  // space are not `\s` in every engine, so they are named.
  const text = value.replace(/[\s 　]+/g, " ").trim();
  if (text.length <= REFERENCE_MAX_CHARS) return text;
  return `${text.slice(0, REFERENCE_MAX_CHARS - 1)}…`;
}

/**
 * A reference from what the person just selected, or null when there is nothing in it.
 * `id` is the caller's to supply so this stays pure (and so a test can read it).
 */
export function makeReference(id: string, page: number, selected: string): ChatReference | null {
  const text = normalizeReferenceText(selected);
  if (!text) return null;
  return { id, page: Math.max(1, Math.trunc(page)), text };
}

/**
 * A reference to a question the model asked on a suggestion card.
 *
 * No page, because it is not in the document -- that is the whole reason it is
 * being asked. Null rather than a sentinel page number so a bad `page` can
 * never be rendered as "page 0".
 */
export function makeQuestionReference(id: string, question: string): ChatReference | null {
  const text = normalizeReferenceText(question);
  if (!text) return null;
  return { id, page: null, text };
}

/** Adds `next` to `list`, dropping an identical quote and then the oldest over the cap. */
export function addReference(
  list: ChatReference[],
  next: ChatReference,
): ChatReference[] {
  // Selecting the same words twice is a slip, not a second reference; the new one wins so
  // the chip order still ends with what was just clicked.
  const kept = list.filter((ref) => !(ref.page === next.page && ref.text === next.text));
  return [...kept, next].slice(-REFERENCE_MAX_COUNT);
}

/** The message as the model receives it: the quotes, then a blank line, then the words. */
export function formatReferencedUserMessage(
  message: string,
  references: ChatReference[],
): string {
  const text = message.trim();
  if (references.length === 0) return text;
  const lines = references.map((ref) =>
    ref.page === null
      ? `Referring to your suggestion: "${ref.text}"`
      : `Referring to the preview (page ${ref.page}): "${ref.text}"`,
  );
  // A reference with no question of its own is still a question -- "look at this" -- so
  // it gets a sentence rather than being sent as a bare quote the model has to guess at.
  return `${lines.join("\n")}\n\n${text || "Take a look at this part."}`;
}

/**
 * The inverse, for drawing a stored message. Anything that does not match is returned
 * whole as `text`: an old message, or one the person typed that way themselves, reads as
 * what it is instead of losing its first line to a bad parse.
 */
export function parseReferencedUserMessage(content: string): {
  references: { page: number | null; text: string }[];
  text: string;
} {
  const lines = content.split("\n");
  const references: { page: number | null; text: string }[] = [];
  let index = 0;
  for (; index < lines.length; index += 1) {
    const preview = lines[index].match(PREVIEW_LINE);
    if (preview) {
      references.push({ page: Number(preview[1]), text: preview[2] });
      continue;
    }
    const suggestion = lines[index].match(SUGGESTION_LINE);
    if (!suggestion) break;
    references.push({ page: null, text: suggestion[1] });
  }
  if (references.length === 0) return { references: [], text: content };
  // The blank line this block was joined with belongs to the block, not to the message.
  if (lines[index] === "") index += 1;
  return { references, text: lines.slice(index).join("\n") };
}
