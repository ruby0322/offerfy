import assert from "node:assert/strict";
import test from "node:test";

import {
  MAP_REQUIREMENTS_TOOL,
  PROPOSE_ACTIONS_TOOL,
  applyAction,
  applyState,
  buildTailorReview,
  openRequirementCount,
  pairTailorCards,
  parseActionList,
  parseRequirementMap,
  tailorAffordances,
} from "./tailor-actions";

function mapPayload(items: unknown[], over: Record<string, unknown> = {}) {
  return { name: MAP_REQUIREMENTS_TOOL, arguments: {}, result: { ok: true, items, ...over } };
}

function actionPayload(items: unknown[]) {
  return { name: PROPOSE_ACTIONS_TOOL, arguments: {}, result: { ok: true, items } };
}

// --- the requirement table --------------------------------------------------

test("the table reads its rows and counts them by status", () => {
  const map = parseRequirementMap(
    mapPayload([
      { requirement: "三年以上後端經驗", status: "in_resume" },
      { requirement: "Kubernetes", status: "partly_in_resume" },
      { requirement: "Go", status: "not_in_resume" },
    ]),
  );
  assert.equal(map?.total, 3);
  assert.equal(map?.counts.in_resume, 1);
  assert.equal(map?.counts.unclear, 0);
});

test("a quote the server could not find is dropped, not shown with a caveat", () => {
  // The row's claim is about the posting and stands on its own; the quote is
  // the one part that would be a fabrication.
  const map = parseRequirementMap(
    mapPayload([
      {
        requirement: "Kubernetes",
        status: "partly_in_resume",
        resume_quote: "ran a Kubernetes fleet",
        resume_quote_found: false,
      },
    ]),
  );
  assert.equal(map?.items[0].resumeQuote, null);
});

test("a quote the server did find travels to the card", () => {
  const map = parseRequirementMap(
    mapPayload([
      {
        requirement: "英文書面溝通",
        status: "in_resume",
        resume_quote: "與美國團隊以英文協作",
        resume_quote_found: true,
      },
    ]),
  );
  assert.equal(map?.items[0].resumeQuote, "與美國團隊以英文協作");
});

test("a row with a status this build does not know is skipped", () => {
  const map = parseRequirementMap(
    mapPayload([
      { requirement: "a", status: "excellent" },
      { requirement: "b", status: "in_resume" },
    ]),
  );
  assert.equal(map?.total, 1);
  assert.equal(map?.items[0].requirement, "b");
});

test("the table reader refuses anything that is not its own tool", () => {
  assert.equal(parseRequirementMap(null), null);
  assert.equal(parseRequirementMap({ name: "read_job", arguments: {}, result: { ok: true } }), null);
  assert.equal(parseRequirementMap(mapPayload([])), null);
  // A failed call carries no ok flag, and rendering its error as a table
  // would be worse than rendering nothing.
  assert.equal(
    parseRequirementMap({
      name: MAP_REQUIREMENTS_TOOL,
      arguments: {},
      result: { error: "requirements must be a list" },
    }),
    null,
  );
});

// --- the suggestion list ----------------------------------------------------

test("the list reads its items and the server's verdict", () => {
  const list = parseActionList(
    actionPayload([
      { id: "a1", title: "改寫摘要", before: "x", after: "y", appliable: true, reason: null },
      { id: "a2", title: "補上 Go", before: "z", after: "w", appliable: false, reason: "before_missing" },
    ]),
  );
  assert.equal(list?.total, 2);
  assert.equal(list?.appliable, 1);
  assert.equal(list?.items[1].reason, "before_missing");
});

test("an item with no pair is an open suggestion, not a dropped one", () => {
  // The shape that lets the list answer a gap in the requirement table: a gap
  // is exactly the case with no `before` to copy.
  const list = parseActionList(
    actionPayload([
      {
        id: "a1",
        kind: "open",
        title: "技能區要不要補上 Go",
        why: "履歷沒有任何 Go 的痕跡",
        asks: ["我有用過 Go", "沒有 Go 經驗，跳過"],
        appliable: false,
        reason: "no_preview",
      },
    ]),
  );
  assert.equal(list?.total, 1);
  assert.equal(list?.items[0].kind, "open");
  assert.equal(list?.items[0].before, null);
  assert.deepEqual(list?.items[0].asks, ["我有用過 Go", "沒有 Go 經驗，跳過"]);
  // It is not appliable, so it must not count toward the apply tally.
  assert.equal(list?.appliable, 0);
});

test("a rewrite is read as an edit and carries no asks by default", () => {
  const list = parseActionList(
    actionPayload([
      { id: "a1", kind: "edit", title: "x", before: "a", after: "b", appliable: true },
    ]),
  );
  assert.equal(list?.items[0].kind, "edit");
  assert.deepEqual(list?.items[0].asks, []);
});

test("the kind is inferred from the pair when the server sent none", () => {
  // So a frontend ahead of the API still renders both shapes.
  const list = parseActionList(
    actionPayload([
      { id: "a1", title: "pair", before: "a", after: "b" },
      { id: "a2", title: "no pair" },
    ]),
  );
  assert.deepEqual(
    list?.items.map((i) => i.kind),
    ["edit", "open"],
  );
});

test("half a pair is never rendered as an edit", () => {
  // The server drops these, but an edit card with no anchor would show an
  // apply button that cannot work, so the reader refuses it too.
  const list = parseActionList(
    actionPayload([{ id: "a1", kind: "edit", title: "half", before: "a" }]),
  );
  assert.equal(list, null);
});

test("non-string asks are discarded rather than rendered", () => {
  const list = parseActionList(
    actionPayload([{ id: "a1", title: "open", asks: ["keep", 7, "", null] }]),
  );
  assert.deepEqual(list?.items[0].asks, ["keep"]);
});

// --- apply state: the part that must not be naive ---------------------------

const SOURCE = "= CV\n\n- Built the payments API\n- Shipped the dashboard\n";

test("a unique before is appliable", () => {
  assert.equal(applyState(SOURCE, "- Shipped the dashboard", "- Shipped two dashboards"), "appliable");
});

test("a before the document repeats is ambiguous", () => {
  const twice = "- Same line\n- Same line\n";
  assert.equal(applyState(twice, "- Same line", "- Changed line"), "ambiguous");
});

test("a before that is not there at all is missing", () => {
  assert.equal(applyState(SOURCE, "- Never written", "- Something"), "missing");
});

test("an identical pair is a no-op", () => {
  assert.equal(applyState(SOURCE, "= CV", "= CV"), "noop");
  assert.equal(applyState(SOURCE, "", "anything"), "noop");
});

test("an added clause reads as applied, not as appliable again", () => {
  // THE case this function exists for. `after` contains `before`, so the
  // naive "before is gone" rule reports not-applied and a second click
  // appends the clause twice.
  const before = "- Built the payments API";
  const after = "- Built the payments API serving 2M requests/day";
  const applied = applyAction(SOURCE, before, after);
  assert.ok(applied);
  assert.ok(applied.includes(after));
  assert.equal(applyState(applied, before, after), "applied");
});

test("a removed clause is not reported applied before it is used", () => {
  // The mirror case: `before` contains `after`, so the naive "after is
  // present" rule hides the button on a change nobody made yet.
  const source = "= CV\n\n- Built the API (intern project)\n";
  const before = "- Built the API (intern project)";
  const after = "- Built the API";
  assert.equal(applyState(source, before, after), "appliable");
  const applied = applyAction(source, before, after);
  assert.equal(applied, "= CV\n\n- Built the API\n");
  assert.equal(applyState(applied!, before, after), "applied");
});

test("applying twice is impossible, because the second call refuses", () => {
  const before = "- Built the payments API";
  const after = "- Built the payments API serving 2M requests/day";
  const once = applyAction(SOURCE, before, after)!;
  assert.equal(applyAction(once, before, after), null);
});

test("applying replaces exactly one occurrence and nothing else", () => {
  const applied = applyAction(SOURCE, "- Shipped the dashboard", "- Shipped two dashboards")!;
  assert.ok(applied.includes("- Built the payments API"));
  assert.ok(applied.includes("- Shipped two dashboards"));
  assert.ok(!applied.includes("- Shipped the dashboard\n"));
});

test("applying refuses every state that is not appliable", () => {
  assert.equal(applyAction("- Same\n- Same\n", "- Same", "- Other"), null);
  assert.equal(applyAction(SOURCE, "- Never written", "- Something"), null);
  assert.equal(applyAction(SOURCE, "= CV", "= CV"), null);
});

test("CJK spans apply as exactly as ASCII ones", () => {
  const source = "= 王小明\n\n- 以 Docker 打包服務\n";
  const applied = applyAction(source, "- 以 Docker 打包服務", "- 以 Docker 打包服務，並以 Kubernetes 管理")!;
  assert.equal(applied, "= 王小明\n\n- 以 Docker 打包服務，並以 Kubernetes 管理\n");
});

test("a pure deletion applies once and then reads as done", () => {
  const source = "= CV\n\n- Keep this\n- Drop this\n";
  assert.equal(applyState(source, "- Drop this\n", ""), "appliable");
  const applied = applyAction(source, "- Drop this\n", "")!;
  assert.equal(applied, "= CV\n\n- Keep this\n");
  assert.equal(applyState(applied, "- Drop this\n", ""), "applied");
});

test("a before living inside an already-applied after elsewhere is not the one replaced", () => {
  // Two lines start the same, and one of them already carries the suggested
  // wording. The free occurrence is the other one.
  const source = "- Built the API serving 2M/day\n- Built the API\n";
  const applied = applyAction(source, "- Built the API\n", "- Built the API serving 2M/day\n")!;
  assert.equal(applied, "- Built the API serving 2M/day\n- Built the API serving 2M/day\n");
});

test("an indented span keeps its indentation", () => {
  // The model is told to copy `before` including indentation, so a reader
  // that trimmed would turn a correct proposal into a missing one.
  const source = "= CV\n\n  - nested bullet\n";
  assert.equal(applyState(source, "  - nested bullet", "  - nested bullet, expanded"), "appliable");
});

// --- joining the two cards --------------------------------------------------

function toolMessage(id: string, payload: unknown) {
  return { id, role: "tool", content: JSON.stringify(payload) };
}

const TABLE = mapPayload([
  { requirement: "Go", status: "not_in_resume" },
  { requirement: "Kubernetes", status: "partly_in_resume" },
  { requirement: "每週可投入三天", status: "off_resume" },
  { requirement: "三年後端經驗", status: "in_resume" },
]);

const SUGGESTIONS = actionPayload([
  { id: "a1", title: "補上 Go", requirement: "Go" },
  {
    id: "a2",
    title: "把 K8s 寫清楚",
    requirement: "Kubernetes",
    before: "ran containers",
    after: "ran containers on Kubernetes",
  },
  { id: "a3", title: "你一週能投入幾天？", requirement: "每週可投入三天", asks: ["我可以三天"] },
  { id: "a4", title: "把摘要縮短" },
]);

test("a suggestion list is drawn inside the table above it", () => {
  const { merged, folded } = pairTailorCards([
    toolMessage("m1", TABLE),
    toolMessage("m2", SUGGESTIONS),
  ]);
  assert.equal(merged.get("m1")?.total, 4);
  assert.ok(folded.has("m2"));
});

test("what the person said ends the turn, so the next list is not pulled back", () => {
  // Two tailor passes in one transcript. Without the boundary the second
  // pass's suggestions would be drawn inside the first pass's table.
  const { merged, folded } = pairTailorCards([
    toolMessage("m1", TABLE),
    { id: "u1", role: "user", content: "再看一次" },
    toolMessage("m2", SUGGESTIONS),
  ]);
  assert.equal(merged.size, 0);
  assert.equal(folded.size, 0);
});

test("a second list in the same turn keeps its own card", () => {
  // The tool's reply asks for a second call when a `before` did not match, so
  // the later list supersedes the earlier one. Folding it in behind the card
  // it corrects would hide the correction.
  const { merged, folded } = pairTailorCards([
    toolMessage("m1", TABLE),
    toolMessage("m2", SUGGESTIONS),
    toolMessage("m3", SUGGESTIONS),
  ]);
  assert.deepEqual([...merged.keys()], ["m1"]);
  assert.deepEqual([...folded], ["m2"]);
});

test("a table with no suggestions after it is left alone", () => {
  const { merged, folded } = pairTailorCards([toolMessage("m1", TABLE)]);
  assert.equal(merged.size, 0);
  assert.equal(folded.size, 0);
});

// --- grouping one merged card -----------------------------------------------

test("rows group by status, in the order they are read in", () => {
  const map = parseRequirementMap(TABLE)!;
  const groups = buildTailorReview(map, parseActionList(SUGGESTIONS));
  assert.deepEqual(
    groups.map((group) => group.key),
    ["not_in_resume", "partly_in_resume", "off_resume", "other", "in_resume"],
  );
});

test("each suggestion lands on the requirement it names", () => {
  const map = parseRequirementMap(TABLE)!;
  const groups = buildTailorReview(map, parseActionList(SUGGESTIONS));
  const byKey = Object.fromEntries(groups.map((group) => [group.key, group]));
  assert.deepEqual(byKey.not_in_resume.items[0].actions.map((a) => a.id), ["a1"]);
  assert.deepEqual(byKey.partly_in_resume.items[0].actions.map((a) => a.id), ["a2"]);
  assert.deepEqual(byKey.in_resume.items[0].actions, []);
});

test("a requirement a resume does not carry is not filed as a gap", () => {
  // The whole point of `off_resume`: availability sits in its own group, so
  // nothing in the card says the resume is missing a line no resume has.
  const map = parseRequirementMap(TABLE)!;
  const groups = buildTailorReview(map, parseActionList(SUGGESTIONS));
  const missing = groups.find((group) => group.key === "not_in_resume");
  assert.deepEqual(missing?.items.map((item) => item.heading), ["Go"]);
  const asked = groups.find((group) => group.key === "off_resume");
  assert.deepEqual(asked?.items.map((item) => item.heading), ["每週可投入三天"]);
});

test("a suggestion that answers no row is kept, not dropped", () => {
  const map = parseRequirementMap(TABLE)!;
  const groups = buildTailorReview(map, parseActionList(SUGGESTIONS));
  const other = groups.find((group) => group.key === "other");
  assert.deepEqual(other?.items.map((item) => item.heading), ["把摘要縮短"]);
});

test("a requirement named with different spacing or case still matches", () => {
  const map = parseRequirementMap(mapPayload([{ requirement: "Go", status: "not_in_resume" }]))!;
  const list = parseActionList(actionPayload([{ id: "a1", title: "x", requirement: " go " }]));
  const groups = buildTailorReview(map, list);
  assert.deepEqual(groups.map((group) => group.key), ["not_in_resume"]);
  assert.equal(groups[0].items[0].actions.length, 1);
});

test("the card stands alone while the suggestions are still coming", () => {
  // The two tool calls land seconds apart, so this is the first paint.
  const map = parseRequirementMap(TABLE)!;
  const groups = buildTailorReview(map, null);
  assert.deepEqual(
    groups.map((group) => group.key),
    ["not_in_resume", "partly_in_resume", "off_resume", "in_resume"],
  );
  assert.ok(groups.every((group) => group.items.every((item) => item.actions.length === 0)));
});

test("empty groups are not drawn", () => {
  const map = parseRequirementMap(mapPayload([{ requirement: "Go", status: "in_resume" }]))!;
  assert.deepEqual(
    buildTailorReview(map, null).map((group) => group.key),
    ["in_resume"],
  );
});

test("what is left to deal with counts everything the resume does not answer", () => {
  assert.equal(openRequirementCount(parseRequirementMap(TABLE)!), 3);
});

// --- what one suggestion offers ---------------------------------------------

function oneAction(over: Record<string, unknown>) {
  return parseActionList(actionPayload([{ id: "a1", title: "x", ...over }]))!.items[0];
}

test("a suggestion with a question AND a rewrite offers both", () => {
  // The defect this pins: the margin drew the replies and returned, so the
  // diff under them was never reached and the apply button was unreachable in
  // the view most people read a pass in.
  const ways = tailorAffordances(
    oneAction({ before: "Go", after: "Go, Kubernetes", asks: ["我有碰過 Kubernetes"] }),
  );
  assert.deepEqual(ways.asks, ["我有碰過 Kubernetes"]);
  assert.equal(ways.rewrite, true);
  assert.equal(ways.quote, true);
  // Still no agent: there are two doors already.
  assert.equal(ways.agent, false);
});

test("a plain rewrite offers the rewrite and nothing to say", () => {
  const ways = tailorAffordances(oneAction({ before: "Go", after: "Go, Kubernetes" }));
  assert.equal(ways.rewrite, true);
  assert.deepEqual(ways.asks, []);
  assert.equal(ways.quote, false);
  assert.equal(ways.agent, false);
});

test("a question with no rewrite offers the replies and a way to write one", () => {
  const ways = tailorAffordances(oneAction({ asks: ["我可以三天"] }));
  assert.equal(ways.rewrite, false);
  assert.equal(ways.quote, true);
  assert.equal(ways.agent, false);
});

test("a card with neither keeps the agent as its last door", () => {
  // The one whose asks were all templates and got dropped on the way out.
  const ways = tailorAffordances(oneAction({}));
  assert.deepEqual(ways.asks, []);
  assert.equal(ways.rewrite, false);
  assert.equal(ways.quote, true);
  assert.equal(ways.agent, true);
});
