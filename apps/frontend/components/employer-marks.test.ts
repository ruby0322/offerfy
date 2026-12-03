import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EMPLOYER_MARKS,
  EMPLOYER_NAMES,
  EMPLOYER_WORDMARKS,
  markPaths,
} from "./employer-marks";

/**
 * The marks file states one numeric rule about itself -- a brand colour is
 * carried only if it clears 1.35:1 against both papers -- and that rule was
 * applied by hand, at generation time, with nothing checking it afterwards.
 * Microsoft is the first mark whose colour is not a single `hex` but four
 * `parts`, so the rule now has a second place to be broken in. These tests
 * are that check.
 */
const MIN_CONTRAST = 1.35;

const css = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../app/[locale]/globals.css"),
  "utf8",
);

/** Both papers, read from the stylesheet so a rebrand cannot leave this stale. */
function papers(): Record<string, string> {
  const found = [...css.matchAll(/--paper:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1]);
  assert.equal(found.length, 2, "expected one --paper for each theme");
  return { light: found[0], dark: found[1] };
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("every brand colour we carry clears the floor against both papers", () => {
  for (const [name, mark] of Object.entries(EMPLOYER_MARKS)) {
    const hues = mark.parts ? mark.parts.map((part) => part.hex) : mark.hex ? [mark.hex] : [];
    for (const hue of hues) {
      for (const [theme, paper] of Object.entries(papers())) {
        const ratio = contrast(hue, paper);
        assert.ok(
          ratio >= MIN_CONTRAST,
          `${name} ${hue} is ${ratio.toFixed(2)}:1 on ${theme} paper — null it instead`,
        );
      }
    }
  }
});

test("a multi-colour mark's parts cover the same ground as its silhouette", () => {
  // `d` is what the monochrome call sites draw, so it has to be the whole
  // mark and not one of the pieces -- a `parts` mark whose `d` was left as a
  // single square would render as one square in every --ink figure.
  for (const [name, mark] of Object.entries(EMPLOYER_MARKS)) {
    if (!mark.parts) continue;
    assert.ok(mark.parts.length > 1, `${name} has parts but only one of them`);
    assert.equal(mark.hex, null, `${name} carries both parts and a single hex`);
    for (const part of mark.parts) {
      assert.ok(part.d.length > 0, `${name} has an empty part`);
      assert.ok(
        mark.d.includes(part.d),
        `${name}'s silhouette is missing the subpath ${part.d}`,
      );
    }
  }
});

test("markPaths paints parts when there are parts and the silhouette when not", () => {
  const microsoft = EMPLOYER_MARKS["Microsoft"];
  assert.ok(microsoft?.parts, "Microsoft should carry four coloured squares");
  assert.equal(markPaths(microsoft.d, microsoft.hex, microsoft.parts).length, 4);
  // A single-colour mark is unchanged by the helper's existence.
  const stripe = EMPLOYER_MARKS["Stripe"];
  assert.deepEqual(markPaths(stripe.d, stripe.hex, stripe.parts), [
    { d: stripe.d, fill: stripe.hex },
  ]);
  // And a mark whose colour could not survive both papers still falls to ink.
  const anthropic = EMPLOYER_MARKS["Anthropic"];
  assert.deepEqual(markPaths(anthropic.d, anthropic.hex, anthropic.parts), [
    { d: anthropic.d, fill: "var(--ink)" },
  ]);
});

test("an employer is marked or a wordmark, never both and never neither", () => {
  for (const name of EMPLOYER_NAMES) {
    const marked = Boolean(EMPLOYER_MARKS[name]);
    const word = EMPLOYER_WORDMARKS.includes(name);
    assert.notEqual(marked, word, `${name} is ${marked && word ? "both" : "neither"}`);
  }
  // Nothing is a wordmark that is not an employer.
  for (const name of EMPLOYER_WORDMARKS) {
    assert.ok(EMPLOYER_NAMES.includes(name), `${name} is a wordmark but not an employer`);
  }
});
