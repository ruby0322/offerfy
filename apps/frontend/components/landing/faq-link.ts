/**
 * One FAQ answer carries a link; this is how `Faq.tsx` finds it.
 *
 * **Why not `t.rich`.** The obvious way to put a link inside a message is
 * next-intl's tag handling, and at runtime it works: `t.rich("items.4.a", {
 * link: ... })` resolves and calls the handler. Its *types* do not. `Messages`
 * is declared as `typeof zhTW` (see `global.ts`), and next-intl's key machinery
 * cannot follow a path through an array, so `items.4.a` -- literal key, not
 * just a template one -- types its values parameter as `undefined` and `tsc`
 * rejects any handler. `next build` typechecks, and a build that fails
 * typecheck leaves no BUILD_ID, so shipping that would have taken the site
 * down rather than merely looked untidy.
 *
 * The alternatives were to cast the handler to `never`, or to turn
 * `landing.faq.items` from an array into a keyed object across three locales.
 * The cast throws away the only thing the types were buying; the restructure
 * is a much larger change to a shape nothing else asked us to touch. Parsing
 * the one tag we define ourselves is smaller than both, and it buys something
 * the index-based approach never had: the linked answer is found *by its
 * markup*, so reordering the FAQ cannot leave the link pointing at the wrong
 * answer.
 *
 * The message format is unchanged -- translators still write
 * `<link>…</link>` -- and `faq-copy.test.ts` pins that exactly one answer per
 * locale carries the pair.
 */

/** Where the one linked answer points: the MCP setup page. */
export const FAQ_LINK_HREF = "/mcp";

export type LinkedAnswer = {
  /** Text before the opening tag. */
  before: string;
  /** The link's visible text, with the tags stripped. */
  label: string;
  /** Text after the closing tag. */
  after: string;
};

const LINKED = /^([\s\S]*?)<link>([\s\S]*?)<\/link>([\s\S]*)$/;

/**
 * Split an answer around its `<link>…</link>` pair, or `null` when it has
 * none -- which is every answer but one, and is the ordinary case.
 */
export function splitLinkedAnswer(answer: string): LinkedAnswer | null {
  const found = LINKED.exec(answer);
  if (!found) return null;
  const [, before, label, after] = found;
  return { before, label, after };
}
