import assert from "node:assert/strict";
import test from "node:test";
import en from "../../messages/en.json";
import zhCN from "../../messages/zh-CN.json";
import zhTW from "../../messages/zh-TW.json";

/**
 * One landing FAQ answer carries a `<link>` pair, and `Faq.tsx` turns it into
 * a link to /mcp through `faq-link.ts` rather than through `t.rich` (that
 * module says why). So the failure this guards is not an exception: a tag
 * that `splitLinkedAnswer` cannot match degrades to plain text, which puts a
 * literal `<link>…</link>` on the page for that locale -- quieter than a 500
 * and likelier to ship.
 *
 * `lib/i18n-parity.test.ts` cannot see it, because parity checks that a key
 * exists, never what is inside the string. Pinning the count both ways means
 * a translator who drops the tag fails here, and one who adds a tag to
 * another answer -- where nothing is looking for it -- fails here too.
 */
const LOCALES = { en, "zh-CN": zhCN, "zh-TW": zhTW };
const answers = (m: typeof en) =>
  (m.landing.faq.items as { q: string; a: string }[]).map((item) => item.a);

test("every locale carries <link> in the fifth answer and nowhere else", () => {
  for (const [name, messages] of Object.entries(LOCALES)) {
    const list = answers(messages as typeof en);
    assert.equal(list.length, 5, `${name} answer count`);
    list.forEach((answer, index) => {
      const open = (answer.match(/<link>/g) ?? []).length;
      const close = (answer.match(/<\/link>/g) ?? []).length;
      assert.equal(open, close, `${name} answer ${index + 1}: unbalanced <link>`);
      assert.equal(open, index === 4 ? 1 : 0, `${name} answer ${index + 1}: <link> count`);
    });
  }
});

