import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Two landing rules whose failure mode is silence: the page still renders, it
 * just renders wrong, in one locale or on one surface. Nothing else in the
 * suite looks at CSS, so these assert on the stylesheet text itself.
 */
const source = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../app/[locale]/globals.css"),
  "utf8",
);

/**
 * Comments stripped before anything is asserted. These tests are about which
 * selectors the browser sees, and the rules they guard are explained in the
 * stylesheet by comments that necessarily quote the wrong way of writing them
 * -- prose naming `:lang(zh-Hans)` as the trap must not read as the trap.
 */
const css = source.replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * The kicker's wide tracking and `text-transform: uppercase` are a Latin
 * treatment. CJK has no uppercase, so on Chinese the rule contributes nothing
 * but the stretch, which reads as a corporate label -- it is dropped there and
 * kept for English.
 *
 * It must be selected with a `lang` prefix match. `:lang(zh-Hans)` looks more
 * correct and is a trap: `:lang()` matches language tags, and `<html lang>`
 * here is `zh-CN` / `zh-TW` (`app/[locale]/layout.tsx`), which carry no script
 * subtag, so `:lang(zh-Hans)` would select nothing and simplified Chinese
 * would silently keep the stretched kicker.
 */
test("the kicker's Latin tracking is dropped for Chinese, by lang prefix", () => {
  assert.match(css, /html\[lang\^="zh"\]\s+\.landing-kicker\b/);
  assert.doesNotMatch(css, /:lang\(zh-Han[st]\)/);
});

/**
 * The hero sub is three clauses, and it should break between them rather than
 * inside one. Where that happens depends on the script, because `ch` is the
 * width of a "0": at 26ch zh-TW breaks after the second 、 and at 24ch it
 * collapses to three lines, while the English needs 40ch to break after its
 * second comma. One measure cannot serve both, so the width is a rule with a
 * Chinese override -- and it lives in CSS rather than in a Tailwind `max-w-`
 * because an unlayered rule here would beat the utility anyway, and a width
 * declared in two places that disagree is worse than one that is only in CSS.
 */
test("the hero sub gets a narrower measure in Chinese than in Latin", () => {
  assert.match(css, /^\.landing-hero-sub \{[^}]*max-width: 40ch;/m);
  assert.match(css, /html\[lang\^="zh"\]\s+\.landing-hero-sub \{[^}]*max-width: 26ch;/m);
});

/**
 * `.landing-feature-shot` -- the screenshot -- has been `0.625rem` all along
 * while the frames around it were square, so a rounded image sat in a square
 * box. The frames take the same value; it is not a new number.
 */
test("the three bordered surfaces share the radius of the shots inside them", () => {
  for (const selector of [
    "landing-demo-frame",
    "landing-feature-figure",
    "landing-cta-block",
  ]) {
    const block = new RegExp(`^\\.${selector} \\{[^}]*\\}`, "m").exec(css);
    assert.ok(block, `no rule block for .${selector}`);
    assert.match(block[0], /border-radius: 0\.625rem;/, `.${selector} has no radius`);
  }
});
