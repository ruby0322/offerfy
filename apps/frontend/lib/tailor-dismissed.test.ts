import assert from "node:assert/strict";
import test from "node:test";

import {
  DISMISSED_CAP,
  addDismissed,
  dismissedInPass,
  dismissedStorageKey,
  parseDismissed,
  removeDismissed,
  undoableDismissal,
  visibleGroups,
} from "./tailor-dismissed";
import type { TailorReviewGroup, TailorReviewItem } from "./tailor-actions";

const item = (dismissKey: string): TailorReviewItem => ({
  key: dismissKey,
  dismissKey,
  heading: dismissKey,
  requirement: null,
  actions: [],
});

const groups = (...spec: [TailorReviewGroup["key"], string[]][]): TailorReviewGroup[] =>
  spec.map(([key, keys]) => ({ key, items: keys.map(item) }));

const pass = groups(
  ["not_in_resume", ["req:a", "req:b"]],
  ["partly_in_resume", ["req:c"]],
);

// --- the stored list -------------------------------------------------------------------

test("the key is per resume, so two resumes never share a worked-through list", () => {
  assert.notEqual(dismissedStorageKey("r1"), dismissedStorageKey("r2"));
  assert.match(dismissedStorageKey("r1"), /r1$/);
});

test("anything that is not a list of strings reads as nothing dismissed", () => {
  assert.deepEqual(parseDismissed(null), []);
  assert.deepEqual(parseDismissed(""), []);
  assert.deepEqual(parseDismissed("not json"), []);
  assert.deepEqual(parseDismissed('{"a":1}'), []);
  // A number in there would match no card and hide nothing, so it is dropped
  // rather than coerced into a key.
  assert.deepEqual(parseDismissed('["req:a",3,"",null,"req:b"]'), ["req:a", "req:b"]);
});

test("dismissing twice does not grow the list, and the newest is last", () => {
  assert.deepEqual(addDismissed([], "req:a"), ["req:a"]);
  assert.deepEqual(addDismissed(["req:a"], "req:b"), ["req:a", "req:b"]);
  // Re-dismissing one that is already there moves it to the end: undo has to
  // reach for what was just put away, not for where it first appeared.
  assert.deepEqual(addDismissed(["req:a", "req:b"], "req:a"), ["req:b", "req:a"]);
});

test("the list is capped, dropping the oldest", () => {
  let list: string[] = [];
  for (let i = 0; i < DISMISSED_CAP + 5; i += 1) list = addDismissed(list, `req:${i}`);
  assert.equal(list.length, DISMISSED_CAP);
  assert.equal(list[list.length - 1], `req:${DISMISSED_CAP + 4}`);
  assert.equal(list[0], "req:5");
  // A stored list that is already over the cap is trimmed on the way back in.
  const long = JSON.stringify(Array.from({ length: DISMISSED_CAP + 10 }, (_, i) => `req:${i}`));
  assert.equal(parseDismissed(long).length, DISMISSED_CAP);
});

test("undo removes it wherever it sits", () => {
  assert.deepEqual(removeDismissed(["req:a", "req:b"], "req:a"), ["req:b"]);
  assert.deepEqual(removeDismissed(["req:a"], "req:zzz"), ["req:a"]);
});

// --- what the column draws -------------------------------------------------------------

test("with nothing dismissed the groups are handed back as they are", () => {
  assert.equal(visibleGroups(pass, new Set()), pass);
});

test("a dismissed card is taken out and the rest stay", () => {
  const out = visibleGroups(pass, new Set(["req:a"]));
  assert.deepEqual(
    out.map((g) => [g.key, g.items.map((i) => i.dismissKey)]),
    [
      ["not_in_resume", ["req:b"]],
      ["partly_in_resume", ["req:c"]],
    ],
  );
});

test("a group whose last card goes is dropped with it, heading and count together", () => {
  const out = visibleGroups(pass, new Set(["req:c"]));
  assert.deepEqual(out.map((g) => g.key), ["not_in_resume"]);
  assert.deepEqual(visibleGroups(pass, new Set(["req:a", "req:b", "req:c"])), []);
});

test("a dismissal from another pass hides nothing and counts for nothing", () => {
  // The stored list is per resume and outlives one posting, so it will hold keys
  // this pass has never heard of.
  assert.equal(visibleGroups(pass, new Set(["req:gone"])), pass);
  assert.equal(dismissedInPass(pass, new Set(["req:gone"])), 0);
  assert.equal(dismissedInPass(pass, new Set(["req:a", "req:gone"])), 1);
  assert.equal(dismissedInPass(pass, new Set(["req:a", "req:b", "req:c"])), 3);
});

// --- undo ------------------------------------------------------------------------------

test("undo reaches for the most recently dismissed card", () => {
  assert.equal(undoableDismissal(pass, ["req:a", "req:c"]), "req:c");
  assert.equal(undoableDismissal(pass, ["req:c", "req:a"]), "req:a");
});

test("undo skips dismissals this pass does not have, rather than doing nothing", () => {
  // Otherwise the control is offered and the column does not change, which reads
  // as a broken button.
  assert.equal(undoableDismissal(pass, ["req:a", "req:gone", "req:other"]), "req:a");
  assert.equal(undoableDismissal(pass, ["req:gone"]), null);
  assert.equal(undoableDismissal(pass, []), null);
});
