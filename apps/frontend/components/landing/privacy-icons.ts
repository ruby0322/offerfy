/**
 * One line icon per privacy promise, in the order the promises are written.
 *
 * **Paired by position, and nothing in the types holds that together** -- the
 * promises come out of the message files, these come out of here. A promise
 * added or removed in the middle would leave every icon below it labelling the
 * wrong line, silently, so `privacy-icons.test.ts` asserts the two lengths
 * match in all three locales and that each icon says what it draws. If you
 * reorder the promises, reorder these with them.
 *
 * Stroked outlines on a 24-box, no fills, drawn to read at 16px: at that size
 * a filled glyph becomes a blob and any detail inside the shape disappears.
 * Three of the six are negations ("off", "we don't", "we never"), which is why
 * two carry a strike -- the toggle says it by being switched left instead, so
 * the set does not come out as three identical slashes.
 */
export type PrivacyIcon = {
  /** What it draws, for the next person deciding whether it still fits. */
  note: string;
  /**
   * The zh-TW lead this belongs to, verbatim. The test asserts it still
   * matches the promise at the same index, which is the only thing that
   * catches a reorder that keeps the count -- the length check cannot. Change
   * a lead in the message file and this fails until you move the icon with it.
   */
  lead: string;
  paths: string[];
};

export const PRIVACY_ICONS: PrivacyIcon[] = [
  {
    note: "a toggle switched off — 「開放媒合」預設關閉",
    lead: "「開放媒合」預設關閉。",
    paths: [
      "M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7z",
      "M8 9.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z",
    ],
  },
  {
    note: "a profile card: an avatar and two text lines, and no contact row",
    lead: "給雇主的那份沒有聯絡方式。",
    paths: [
      "M3 6h18v12H3z",
      "M8.6 10.1a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z",
      "M13.4 11h4.1",
      "M13.4 14h3",
    ],
  },
  {
    note: "an eye — you can see who looked",
    lead: "被誰看過，你查得到。",
    paths: [
      "M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z",
      "M12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z",
    ],
  },
  {
    note: "a closed padlock — the match score stays with you",
    lead: "配對分數只有你看得到。",
    paths: ["M5.5 11h13v9.5h-13z", "M8.5 11V7.8a3.5 3.5 0 0 1 7 0V11"],
  },
  {
    note: "a paper plane, struck through — we never submit for you",
    lead: "我們不會代你投遞。",
    // The strike runs top-left to bottom-right, against the tag's below it.
    // Matching the tag's direction laid this one along the plane's own long
    // edge, where it read as a fold rather than a negation. Crossing the glyph
    // is what carries the meaning; the angle is not worth the ambiguity.
    paths: ["M3.5 12.2 20.5 4.5l-7 16-2.6-6.6z", "M4 4 20 20"],
  },
  {
    note: "a price tag, struck through — the data is not for sale",
    lead: "不賣個人資料。",
    paths: ["M12.2 3.5H20v7.8l-9 9-7.8-7.8z", "M16.3 7.7h.01", "M4 20 20 4"],
  },
];
