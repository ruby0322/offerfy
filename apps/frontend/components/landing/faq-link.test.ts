import assert from "node:assert/strict";
import test from "node:test";
import en from "../../messages/en.json";
import zhCN from "../../messages/zh-CN.json";
import zhTW from "../../messages/zh-TW.json";
import { splitLinkedAnswer } from "./faq-link";

const LOCALES = { en, "zh-CN": zhCN, "zh-TW": zhTW };
const answers = (m: typeof en) =>
  (m.landing.faq.items as { q: string; a: string }[]).map((item) => item.a);

test("splits an answer around its one <link> tag", () => {
  const parts = splitLinkedAnswer("before <link>the label</link> after");
  assert.deepEqual(parts, { before: "before ", label: "the label", after: " after" });
});

test("an answer with no tag is not a linked answer", () => {
  assert.equal(splitLinkedAnswer("plain text, no markup at all"), null);
});

test("a tag opened and never closed is not a linked answer", () => {
  assert.equal(splitLinkedAnswer("dangling <link>never closed"), null);
});

test("the label is the text between the tags, never the tags themselves", () => {
  const parts = splitLinkedAnswer("a<link>b</link>c");
  assert.equal(parts?.label, "b");
  assert.doesNotMatch(`${parts?.before}${parts?.label}${parts?.after}`, /<\/?link>/);
});

/**
 * The reason this module exists: exactly one answer per locale is linked, and
 * `Faq.tsx` finds it by the markup rather than by a hardcoded index, so a
 * reordered FAQ cannot silently point the link at the wrong answer.
 */
test("exactly one answer per locale is linked, and it splits cleanly", () => {
  for (const [name, messages] of Object.entries(LOCALES)) {
    const linked = answers(messages as typeof en)
      .map(splitLinkedAnswer)
      .filter((parts) => parts !== null);
    assert.equal(linked.length, 1, `${name}: linked answer count`);
    assert.ok(linked[0]!.label.length > 0, `${name}: empty link label`);
    assert.ok(linked[0]!.before.length > 0, `${name}: link starts the answer`);
  }
});
