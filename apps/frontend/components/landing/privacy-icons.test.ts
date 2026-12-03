import assert from "node:assert/strict";
import test from "node:test";
import en from "../../messages/en.json";
import zhCN from "../../messages/zh-CN.json";
import zhTW from "../../messages/zh-TW.json";
import { PRIVACY_ICONS } from "./privacy-icons";

const LOCALES = { en, "zh-CN": zhCN, "zh-TW": zhTW };

/**
 * The icons live in code and the promises live in the message files, paired by
 * position. Nothing in the type system holds those two lengths together, so a
 * seventh promise would render with no icon and -- worse -- a promise removed
 * from the middle would leave every icon after it describing the wrong line.
 */
test("there is exactly one icon per promise, in every locale", () => {
  for (const [name, messages] of Object.entries(LOCALES)) {
    const promises = (messages as typeof en).landing.privacy.promises;
    assert.equal(PRIVACY_ICONS.length, promises.length, `${name}: icon/promise count`);
  }
});

/**
 * The length check above catches a promise added or removed. It cannot catch
 * a reorder that keeps the count -- six promises shuffled would render six
 * icons describing the wrong lines, and nothing would fail. Each icon carries
 * the zh-TW lead it belongs to, so this pins the pairing itself.
 */
test("each icon still sits beside the promise it was drawn for", () => {
  const promises = zhTW.landing.privacy.promises as { lead: string; rest: string }[];
  PRIVACY_ICONS.forEach((icon, index) => {
    assert.equal(
      promises[index]?.lead,
      icon.lead,
      `icon ${index} (${icon.note}) no longer sits beside its promise — ` +
        `move the icon with the copy, or update its \`lead\``,
    );
  });
});

test("every icon is drawable and says what it draws", () => {
  for (const [index, icon] of PRIVACY_ICONS.entries()) {
    assert.ok(icon.paths.length > 0, `icon ${index} has no paths`);
    for (const d of icon.paths) {
      assert.match(d, /^M/, `icon ${index}: path does not start with a move`);
    }
    assert.ok(icon.note.length > 0, `icon ${index} has no note saying what it draws`);
  }
});
