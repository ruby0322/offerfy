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
 * The hero component, for the two rules below that are about CSS and markup
 * agreeing. Comments are not stripped from it: the assertions quote class
 * names that its prose also mentions, and a `className` match is specific
 * enough that a sentence cannot satisfy it.
 */
const hero = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), "../components/landing/Hero.tsx"),
  "utf8",
);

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

/**
 * A filled `.landing-cta` sits next to a hairline `.landing-cta-ghost` in both
 * the hero and the closing block, and the ghost's 1px border made it 2px
 * taller -- small enough to read as sloppy rendering rather than as a bug.
 * `.landing-cta` carries a transparent border of its own to match it.
 *
 * The transparent border must NOT go on the `.landing-cta, .rr-btn` list that
 * declares the shared button, because `.rr-btn` is the dashboard's button and
 * every one of them would grow 2px. That is the regression this guards: the
 * tidying instinct is to fold the one-property rule back into the list above
 * it, and nothing on the landing page would look any different if you did.
 */
test("the filled CTA matches the ghost's height without growing .rr-btn", () => {
  assert.match(css, /^\.landing-cta \{[^}]*border: 1px solid transparent;/m);
  const shared = /^\.landing-cta,\s*\n\.rr-btn \{[^}]*\}/m.exec(css);
  assert.ok(shared, "no shared .landing-cta, .rr-btn rule");
  assert.match(shared[0], /border: 0;/, ".rr-btn no longer declares border: 0");
  assert.doesNotMatch(shared[0], /border: 1px/, ".rr-btn would inherit the hero's border");
});

/**
 * The hero headline is 2.1rem for Latin and 2.4rem for CJK below 600px,
 * because the same column holds six Chinese characters or twenty Latin ones:
 * at one shared 2.4rem the English wraps and orphans "job." on a line of its
 * own.
 *
 * Both halves of that have to stay out of Tailwind. An unlayered rule in
 * globals.css beats a utility, so a `text-[…]` on the element would be dead
 * markup that still reads as the source of truth -- the next person changes
 * it, nothing moves, and the real number is somewhere else entirely.
 */
test("the hero headline is sized per script, in CSS and not on the element", () => {
  assert.match(css, /^\.landing-hero-title \{[^}]*font-size: 2\.1rem;/m);
  assert.match(css, /html\[lang\^="zh"\]\s+\.landing-hero-title \{[^}]*font-size: 2\.4rem;/m);
  const h1 = /<h1[^>]*className="([^"]*)"/.exec(hero);
  assert.ok(h1, "no h1 with a className in Hero.tsx");
  assert.match(h1[1], /\blanding-hero-title\b/);
  assert.doesNotMatch(h1[1], /(?:^|\s|:)text-\[/, "the headline size is back on the element");
});

/**
 * The hero's actions are a stacked column of full-width buttons on a narrow
 * screen and a wrapped row from 600px up, and the whole of that lives in
 * `.landing-hero-actions`. The same trap as the headline, with a worse failure:
 * a `flex md:flex-row` left on the element would be overridden by the grid
 * here at every width, so the markup would describe a layout the page has
 * never once rendered.
 */
test("the hero actions carry no layout utilities of their own", () => {
  assert.match(css, /^\.landing-hero-actions \{[^}]*display: grid;/m);
  const div = /<div className="([^"]*landing-hero-actions[^"]*)"/.exec(hero);
  assert.ok(div, "no .landing-hero-actions div in Hero.tsx");
  assert.doesNotMatch(
    div[1],
    /\b(?:flex|grid|gap-|items-|justify-|flex-wrap)\b/,
    "layout is split between Tailwind and globals.css",
  );
});

/**
 * Every selector in the narrow block for the editor must be scoped under
 * `.landing-hero`, and this is the test that would have saved an hour.
 *
 * The base `.landing-mock-*` rules are plain class selectors written later in
 * the stylesheet than the media query that overrides them, so at equal
 * specificity the base rule wins on source order. `display: none` on the
 * card's title bar was therefore ignored by a `display: flex` eighty lines
 * further down, and the bar went on rendering with nothing in either rule
 * looking wrong -- the same failure that made `html[lang^="zh"]` necessary
 * above, and the same failure mode: the page renders, it just renders the
 * thing you removed.
 *
 * The prefix lifts them to (0,2,0) and settles it by specificity, which does
 * not care where the block sits. Moving the block below the base rules would
 * also work and is exactly the fix that stops working the next time someone
 * reorders this file, which is why the prefix is the rule and this asserts on
 * it rather than on ordering.
 *
 * The fold is 899px, not the 599px it was: the editor stopped having a phone
 * shape and a desktop shape and started having a composition and a stack, and
 * the stack is everything below the product's own narrow breakpoint. Only the
 * selectors that touch `.landing-mock` need the prefix -- the block also
 * overrides `.landing-hero` itself, whose base rule is written *above* the
 * media query, where source order is already on the override's side.
 */
test("the narrow rules for the editor all out-specify the base ones", () => {
  const marker = "@media (max-width: 899px) {";
  let start = -1;
  for (let at = css.indexOf(marker); at !== -1; at = css.indexOf(marker, at + 1)) {
    let depth = 0;
    let end = at;
    for (; end < css.length; end += 1) {
      if (css[end] === "{") depth += 1;
      else if (css[end] === "}" && (depth -= 1) === 0) break;
    }
    if (css.slice(at, end).includes(".landing-mock")) {
      start = at;
      break;
    }
  }
  assert.notEqual(start, -1, "no max-width: 899px block styling .landing-mock");

  let depth = 0;
  let end = start;
  for (; end < css.length; end += 1) {
    if (css[end] === "{") depth += 1;
    else if (css[end] === "}" && (depth -= 1) === 0) break;
  }
  const body = css.slice(start + marker.length, end);

  const selectors = [...body.matchAll(/([^{}]+)\{/g)]
    .flatMap((match) => match[1].split(","))
    .map((selector) => selector.trim())
    .filter(Boolean);

  assert.ok(selectors.length >= 5, `only found ${selectors.length} selectors`);
  for (const selector of selectors) {
    assert.ok(
      selector.startsWith(".landing-hero"),
      `"${selector}" is not in the hero at all, so it is overriding something else`,
    );
    if (!selector.includes(".landing-mock")) continue;
    assert.ok(
      selector.startsWith(".landing-hero "),
      `"${selector}" is not scoped under .landing-hero, so the base rule beats it`,
    );
  }
});
