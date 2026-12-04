/**
 * Where a quoted phrase sits on the rendered page.
 *
 * The fields tab's highlights are keyed on structural unit ids and the bands come
 * from the backend. A tailor card has no unit id: `requirement.resumeQuote` and
 * `action.before` are verbatim *text*, so the only way to point at the line they
 * mean is to find that text in the page's own text layer.
 *
 * Pure, and in the same shape as `preview-highlight.ts`: a function of a layer and
 * a string, and every input it cannot make sense of becomes "draw nothing". The
 * result is `PreviewBand[]`, so `PreviewHighlight` draws it with no new geometry.
 */

import type { PreviewBand, PreviewTextLayer } from "./api";

/**
 * The form two strings are compared in.
 *
 * A quote comes from the Typst source and a span comes from the compiled PDF, so
 * the two never match byte for byte: the source writes `*Languages:*` where the
 * page renders `Languages:`, a bullet gains a `• `, and Typst turns a straight
 * apostrophe into a curly one. This strips the markup the page does not show,
 * folds the quote marks it rewrites, and collapses runs of space -- which is as
 * far as a normaliser should go. Anything cleverer starts matching lines the
 * reader would not call the same line.
 */
export function normaliseQuote(text: string): string {
  return text
    .replace(/[*_`]/g, "")
    .replace(/^[-–—•]\s*/, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The shortest run of text worth matching: below this, every line contains it. */
const MIN_MATCH = 12;

/**
 * The rendered lines that carry `quote`, across every page.
 *
 * A quote can be longer than one rendered line -- the page wraps where the source
 * does not -- so a span counts when either string contains the other. That is
 * deliberately generous in one direction: a wrapped sentence marks all of its
 * lines, which is what the reader means by "this line".
 *
 * Empty for a quote too short to be distinctive, so a one-word `resumeQuote`
 * never lights up half the page.
 */
export function bandsForQuote(
  layers: readonly PreviewTextLayer[],
  quote: string | null | undefined,
): PreviewBand[] {
  if (!quote) return [];
  const needle = normaliseQuote(quote);
  if (needle.length < MIN_MATCH) return [];

  const out: PreviewBand[] = [];
  layers.forEach((layer, page) => {
    if (!layer || layer.width <= 0) return;
    for (const span of layer.spans) {
      const hay = normaliseQuote(span.text);
      if (hay.length < MIN_MATCH) continue;
      if (!hay.includes(needle) && !needle.includes(hay)) continue;
      if (!Number.isFinite(span.y) || !Number.isFinite(span.height)) continue;
      if (span.height <= 0) continue;
      out.push({ page, y: span.y, height: span.height });
    }
  });
  return out;
}

/** The bands of every quote given, deduplicated: one card can point at several lines. */
export function bandsForQuotes(
  layers: readonly PreviewTextLayer[],
  quotes: readonly (string | null | undefined)[],
): PreviewBand[] {
  const seen = new Set<string>();
  const out: PreviewBand[] = [];
  for (const quote of quotes) {
    for (const band of bandsForQuote(layers, quote)) {
      const key = `${band.page}:${band.y}:${band.height}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(band);
    }
  }
  return out;
}
