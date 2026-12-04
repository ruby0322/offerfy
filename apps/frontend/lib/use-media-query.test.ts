import assert from "node:assert/strict";
import test from "node:test";
import { visualViewportBottom } from "./use-media-query";

/**
 * The editor shell is sized from the visual viewport so the composer is not
 * left under the on-screen keyboard. These are about which number that is.
 *
 * The hook around it needs a DOM, but the rule that was wrong is arithmetic:
 * it used the visual viewport's HEIGHT, which is only the right answer while
 * the viewport is still at the top of the page.
 */

/** A phone with no keyboard up: the visual viewport fills the layout one. */
const AT_REST = { height: 780, offsetTop: 0 };

/**
 * The same phone with the keyboard open, iOS-style: the layout viewport is
 * still 780, the visual viewport is 480, and the page has been scrolled 300
 * down so the focused composer clears the keys.
 */
const KEYBOARD = { height: 480, offsetTop: 300 };

test("with nothing to clear, the shell is the viewport height as before", () => {
  assert.equal(visualViewportBottom(AT_REST), 780);
});

/**
 * The regression. `height` alone gives 480, so a shell starting at the top of
 * the document ends at y=480 while the reader can see down to y=780 -- 300px
 * of page background below the composer, which is what was reported on iOS
 * Safari on 2026-12-04.
 */
test("with the keyboard up, the shell reaches the bottom of what is visible", () => {
  const visibleBottom = KEYBOARD.offsetTop + KEYBOARD.height;
  assert.equal(visualViewportBottom(KEYBOARD), visibleBottom);
  assert.notEqual(visualViewportBottom(KEYBOARD), KEYBOARD.height);
  // The gap that used to show as a blank block.
  assert.equal(visibleBottom - visualViewportBottom(KEYBOARD), 0);
  assert.equal(visibleBottom - KEYBOARD.height, 300);
});

/**
 * It can never exceed the layout viewport: offsetTop is capped at
 * layoutHeight - height, so the sum is the layout height at most. A shell
 * taller than the page would reintroduce the scroll this is avoiding.
 */
test("the shell never grows past the layout viewport", () => {
  const layout = 780;
  for (const offsetTop of [0, 1, 150, 300]) {
    const height = layout - offsetTop;
    assert.equal(visualViewportBottom({ height, offsetTop }), layout);
  }
});

test("sub-pixel scroll offsets are rounded, not passed through", () => {
  assert.equal(visualViewportBottom({ height: 479.6, offsetTop: 300.2 }), 780);
  assert.equal(Number.isInteger(visualViewportBottom({ height: 0.5, offsetTop: 0.4 })), true);
});
