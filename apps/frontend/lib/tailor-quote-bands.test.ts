import assert from "node:assert/strict";
import test from "node:test";

import type { PreviewTextLayer } from "./api";
import { bandsForQuote, bandsForQuotes, normaliseQuote } from "./tailor-quote-bands";

function span(text: string, y: number, height = 12) {
  return { text, x: 36, y, width: 400, height, size: 10 };
}

function layer(spans: ReturnType<typeof span>[]): PreviewTextLayer {
  return { width: 595.28, height: 841.89, spans };
}

const PAGE = layer([
  span("Implemented Go REST APIs for account ledger operations", 202),
  span("Maintained project documentation and setup guides", 331),
  span("• Languages: Go, Python, SQL, JavaScript", 751),
  span("2026", 434),
]);

test("a quote is found on the line that carries it", () => {
  const bands = bandsForQuote([PAGE], "Maintained project documentation and setup guides");
  assert.deepEqual(bands, [{ page: 0, y: 331, height: 12 }]);
});

test("the source's markup is not on the page, so it is stripped before matching", () => {
  // `*Languages:*` in the Typst source renders as `Languages:`, and the page
  // puts a bullet in front of it. Neither difference is the reader's.
  const bands = bandsForQuote([PAGE], "- *Languages:* Go, Python, SQL, JavaScript");
  assert.deepEqual(bands, [{ page: 0, y: 751, height: 12 }]);
});

test("Typst's curly apostrophe matches the source's straight one", () => {
  const page = layer([span("Diagnosed students’ lab environment issues", 400)]);
  const bands = bandsForQuote([page], "Diagnosed students' lab environment issues");
  assert.equal(bands.length, 1);
});

test("a quote the page wrapped marks every line it wrapped onto", () => {
  const page = layer([
    span("Designed order and menu schemas in PostgreSQL and built", 462),
    span("the backend API in Go", 476),
  ]);
  const bands = bandsForQuote(
    [page],
    "Designed order and menu schemas in PostgreSQL and built the backend API in Go",
  );
  assert.deepEqual(
    bands.map((band) => band.y),
    [462, 476],
  );
});

test("a quote too short to be distinctive marks nothing", () => {
  assert.deepEqual(bandsForQuote([PAGE], "Go"), []);
  // And a span that short is never matched either, so a stray "2026" on the
  // page does not light up for a quote that happens to contain it.
  assert.deepEqual(bandsForQuote([PAGE], "Shipped in 2026 after review"), []);
});

test("nothing to match on is nothing to draw", () => {
  assert.deepEqual(bandsForQuote([PAGE], null), []);
  assert.deepEqual(bandsForQuote([PAGE], ""), []);
  assert.deepEqual(bandsForQuote([], "Maintained project documentation"), []);
  assert.deepEqual(
    bandsForQuote([layer([])], "Maintained project documentation and setup"),
    [],
  );
});

test("a layer with no usable width is skipped rather than divided by", () => {
  const broken = { width: 0, height: 841, spans: [span("Maintained project documentation", 10)] };
  assert.deepEqual(bandsForQuote([broken], "Maintained project documentation"), []);
});

test("a span with no positive height cannot be drawn", () => {
  const page = layer([span("Maintained project documentation and setup", 331, 0)]);
  assert.deepEqual(bandsForQuote([page], "Maintained project documentation and setup"), []);
});

test("the page number comes from the layer the span was on", () => {
  const first = layer([span("Implemented a gRPC service in Go", 290)]);
  const second = layer([span("Built a Go API with PostgreSQL to reserve rooms", 611)]);
  const bands = bandsForQuote([first, second], "Built a Go API with PostgreSQL to reserve rooms");
  assert.deepEqual(bands, [{ page: 1, y: 611, height: 12 }]);
});

test("two quotes that name the same line yield one band", () => {
  const bands = bandsForQuotes([PAGE], [
    "Maintained project documentation and setup guides",
    "- Maintained project documentation and setup guides",
  ]);
  assert.equal(bands.length, 1);
});

test("several quotes keep the order they were given", () => {
  const bands = bandsForQuotes([PAGE], [
    "- Languages: Go, Python, SQL, JavaScript",
    "Implemented Go REST APIs for account ledger operations",
  ]);
  assert.deepEqual(
    bands.map((band) => band.y),
    [751, 202],
  );
});

test("normalising folds the differences the page introduces", () => {
  assert.equal(normaliseQuote("  *Tools:*   React,  Docker "), "tools: react, docker");
  assert.equal(normaliseQuote("• Wrote tests"), "wrote tests");
  assert.equal(normaliseQuote("“quoted”"), '"quoted"');
});
