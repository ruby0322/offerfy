import assert from "node:assert/strict";
import test from "node:test";

import {
  REFERENCE_MAX_CHARS,
  REFERENCE_MAX_COUNT,
  addReference,
  formatReferencedUserMessage,
  makeQuestionReference,
  makeReference,
  normalizeReferenceText,
  parseReferencedUserMessage,
  type ChatReference,
} from "./chat-reference";

const ref = (id: string, page: number, text: string): ChatReference => ({ id, page, text });

test("normalize collapses the line breaks the typesetter put in", () => {
  assert.equal(
    normalizeReferenceText("Built the\n  data pipeline\nin Python"),
    "Built the data pipeline in Python",
  );
});

test("normalize collapses the spaces CJK text arrives with", () => {
  // A no-break space and an ideographic space are not `\s` everywhere.
  assert.equal(normalizeReferenceText("國立臺灣大學 　 資訊工程學系"), "國立臺灣大學 資訊工程學系");
});

test("normalize answers empty for a selection of nothing but whitespace", () => {
  assert.equal(normalizeReferenceText("  \n 　 "), "");
});

test("normalize clips a long selection to the cap, ellipsis included", () => {
  const long = "a".repeat(REFERENCE_MAX_CHARS + 50);
  const text = normalizeReferenceText(long);
  assert.equal(text.length, REFERENCE_MAX_CHARS);
  assert.ok(text.endsWith("…"));
});

test("makeReference refuses a blank selection and floors the page at 1", () => {
  assert.equal(makeReference("a", 1, "   "), null);
  assert.deepEqual(makeReference("a", 0, "Hello"), { id: "a", page: 1, text: "Hello" });
  assert.deepEqual(makeReference("a", 3, " Hello "), { id: "a", page: 3, text: "Hello" });
});

test("adding the same quote twice keeps one, at the end", () => {
  const list = [ref("1", 1, "Alpha"), ref("2", 1, "Beta")];
  const next = addReference(list, ref("3", 1, "Alpha"));
  assert.deepEqual(
    next.map((r) => r.id),
    ["2", "3"],
  );
});

test("the same words on another page are a different reference", () => {
  const next = addReference([ref("1", 1, "Alpha")], ref("2", 2, "Alpha"));
  assert.equal(next.length, 2);
});

test("adding past the cap drops the oldest", () => {
  let list: ChatReference[] = [];
  for (let i = 0; i < REFERENCE_MAX_COUNT + 2; i += 1) {
    list = addReference(list, ref(`${i}`, 1, `Line ${i}`));
  }
  assert.equal(list.length, REFERENCE_MAX_COUNT);
  assert.equal(list[0].id, "2");
  assert.equal(list[list.length - 1].id, `${REFERENCE_MAX_COUNT + 1}`);
});

test("format puts the quotes above the question", () => {
  const text = formatReferencedUserMessage("Make this shorter", [ref("1", 2, "Led a team of four")]);
  assert.equal(
    text,
    'Referring to the preview (page 2): "Led a team of four"\n\nMake this shorter',
  );
});

test("format with no references is just the trimmed message", () => {
  assert.equal(formatReferencedUserMessage("  Hello  ", []), "Hello");
});

test("a reference sent with no words of its own still asks something", () => {
  const text = formatReferencedUserMessage("   ", [ref("1", 1, "Alpha")]);
  assert.ok(text.endsWith("\n\nTake a look at this part."));
});

test("parse is the inverse of format, for one reference and for several", () => {
  for (const references of [
    [ref("1", 1, "Alpha")],
    [ref("1", 1, "Alpha"), ref("2", 3, "Beta and gamma")],
  ]) {
    const content = formatReferencedUserMessage("Tighten these", references);
    assert.deepEqual(parseReferencedUserMessage(content), {
      references: references.map((r) => ({ page: r.page, text: r.text })),
      text: "Tighten these",
    });
  }
});

test("parse keeps a multi-line question whole", () => {
  const content = formatReferencedUserMessage("First line\n\nSecond line", [ref("1", 1, "Alpha")]);
  assert.equal(parseReferencedUserMessage(content).text, "First line\n\nSecond line");
});

test("parse leaves an ordinary message alone", () => {
  const content = 'Referring to something: "not our line"\n\nand a question';
  assert.deepEqual(parseReferencedUserMessage(content), { references: [], text: content });
});

test("parse survives a quote mark inside the quoted text", () => {
  const content = formatReferencedUserMessage("Fix it", [ref("1", 1, 'the "lead" role')]);
  assert.deepEqual(parseReferencedUserMessage(content).references, [
    { page: 1, text: 'the "lead" role' },
  ]);
});

test("a question off a suggestion card carries no page", () => {
  assert.equal(makeQuestionReference("q1", "   "), null);
  assert.deepEqual(makeQuestionReference("q1", " 你用過哪些生成式 AI 工具？ "), {
    id: "q1",
    page: null,
    text: "你用過哪些生成式 AI 工具？",
  });
});

test("a question reference round-trips on its own line", () => {
  const question = makeQuestionReference("q1", "你用過哪些生成式 AI 工具？")!;
  const content = formatReferencedUserMessage("主要是 Copilot 跟 Claude Code", [question]);
  assert.equal(
    content,
    'Referring to your suggestion: "你用過哪些生成式 AI 工具？"\n\n主要是 Copilot 跟 Claude Code',
  );
  assert.deepEqual(parseReferencedUserMessage(content), {
    references: [{ page: null, text: "你用過哪些生成式 AI 工具？" }],
    text: "主要是 Copilot 跟 Claude Code",
  });
});

test("the two kinds of quote travel in one message", () => {
  // The person can point at the page and answer a card's question in the same
  // turn, and the block has to come back out in the order it went in.
  const references = [
    ref("1", 2, "Led a team of four"),
    makeQuestionReference("q1", "你帶過幾個人？")!,
  ];
  const content = formatReferencedUserMessage("Both of these", references);
  assert.deepEqual(parseReferencedUserMessage(content), {
    references: [
      { page: 2, text: "Led a team of four" },
      { page: null, text: "你帶過幾個人？" },
    ],
    text: "Both of these",
  });
});
