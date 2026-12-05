import assert from "node:assert/strict";
import test from "node:test";

import {
  MAP_REQUIREMENTS_TOOL,
  PROPOSE_ACTIONS_TOOL,
  pairTailorCards,
} from "./tailor-actions";
import {
  appliedQuotes,
  liveMarginPass,
  marginQuotes,
  marginShown,
  type MarginMessage,
} from "./tailor-margin";

// Ids matter now: `pairTailorCards` keys a table's suggestions by the table
// message's own id, so a fixture without one can never be paired.
let seq = 0;
function tool(name: string, result: unknown, id = `m${(seq += 1)}`): MarginMessage {
  return { id, role: "tool", content: JSON.stringify({ name, arguments: {}, result }) };
}

const TABLE = tool(MAP_REQUIREMENTS_TOOL, {
  ok: true,
  items: [
    {
      requirement: "Comfortable with SQL",
      status: "partly_in_resume",
      resume_quote: "Designed order and menu schemas in PostgreSQL",
      resume_quote_found: true,
      note: "schema yes, queries no",
    },
    { requirement: "Scripting in Python", status: "in_resume" },
  ],
});

const LIST = tool(PROPOSE_ACTIONS_TOOL, {
  ok: true,
  items: [
    {
      id: "a1",
      kind: "edit",
      title: "Add the query example",
      requirement: "Comfortable with SQL",
      before: "- Designed order and menu schemas in PostgreSQL",
      after: "- Designed order and menu schemas in PostgreSQL, and wrote the usage report",
    },
  ],
});

const said = (role: string, content = "...") => ({ role, content });

test("a finished pass at the end of the thread is the one to draw", () => {
  const pass = liveMarginPass([said("user", "tailor this"), TABLE, LIST]);
  assert.ok(pass);
  assert.equal(pass.map.total, 2);
  assert.equal(pass.list?.items.length, 1);
});

test("the assistant's own closing sentence does not end the pass", () => {
  // It is part of the same turn -- the model says "here is what I found" after
  // writing the cards -- so the margin has to survive it.
  const pass = liveMarginPass([said("user"), TABLE, LIST, said("assistant", "七項對過了")]);
  assert.ok(pass);
  assert.equal(pass.list?.items.length, 1);
});

test("the next thing the person says does NOT take it away", () => {
  // This used to return null, and that is the behaviour that was wrong: a pass
  // cleared by the next turn could not be worked through. The cards persist now
  // and dismissing them is the way out -- see `tailor-dismissed.ts`.
  const pass = liveMarginPass([said("user"), TABLE, LIST, said("user", "改第二項")]);
  assert.ok(pass);
  assert.equal(pass.list?.items.length, 1);
});

test("a table with no suggestions yet draws on its own", () => {
  const pass = liveMarginPass([said("user"), TABLE]);
  assert.ok(pass);
  assert.equal(pass.list, null);
  assert.equal(pass.map.items.length, 2);
});

test("a pass several turns back is still the pass", () => {
  // Answering one card, asking about another and coming back is the whole point
  // of persisting: nothing in the conversation since is a tailor pass, so this
  // one is still what the margin is about.
  const messages = [said("user"), TABLE, LIST, said("user"), said("assistant", "好")];
  const pass = liveMarginPass(messages);
  assert.ok(pass);
  assert.equal(pass.map.total, 2);
  assert.equal(pass.list?.items.length, 1);
});

test("a newer pass in a later turn replaces the older one", () => {
  const second = tool(MAP_REQUIREMENTS_TOOL, {
    ok: true,
    items: [{ requirement: "Knows Kubernetes", status: "not_in_resume" }],
  });
  const pass = liveMarginPass([said("user"), TABLE, LIST, said("user"), second]);
  assert.ok(pass);
  assert.equal(pass.map.items[0].requirement, "Knows Kubernetes");
});

test("the newest pass wins when a turn ran two", () => {
  const second = tool(MAP_REQUIREMENTS_TOOL, {
    ok: true,
    items: [{ requirement: "Knows Kubernetes", status: "not_in_resume" }],
  });
  const pass = liveMarginPass([said("user"), TABLE, LIST, second]);
  assert.ok(pass);
  assert.equal(pass.map.items[0].requirement, "Knows Kubernetes");
});

test("a second list in one turn does not blank the margin", () => {
  // The bug this file exists to pin. `pairTailorCards` folds the FIRST list into
  // the table and leaves the second standalone; the margin must show that pairing,
  // not decide it has nothing to draw. A tailor run emits a second list whenever
  // it corrects a `before` that did not match, so this is a normal shape.
  const pass = liveMarginPass([said("user"), TABLE, LIST, LIST]);
  assert.ok(pass);
  assert.equal(pass.list?.items.length, 1);
});

test("a suggestion list the parser rejects leaves the table on screen", () => {
  // The other half of the same bug: a list still streaming, or one whose items
  // are all malformed, used to take the whole pass away. The table is still worth
  // drawing -- it is what the reader was already looking at.
  const junk = tool(PROPOSE_ACTIONS_TOOL, { ok: true });
  const pass = liveMarginPass([said("user"), TABLE, junk]);
  assert.ok(pass);
  assert.equal(pass.map.total, 2);
  assert.equal(pass.list, null);
});

test("the margin pairs exactly as the thread does", () => {
  // Not a re-derivation of the join: the same function, so the two cannot drift.
  const messages = [said("user"), TABLE, LIST];
  const { merged } = pairTailorCards(messages);
  const pass = liveMarginPass(messages);
  assert.ok(pass);
  // Structural, not reference: `liveMarginPass` runs the pairing itself, so the
  // objects are two results of the same function rather than one shared one.
  assert.deepEqual(pass.list, merged.get(TABLE.id!));
});

test("a list with no table before it has nothing to pair with", () => {
  assert.equal(liveMarginPass([said("user"), LIST]), null);
});

test("an empty thread, and junk in a tool row, both draw nothing", () => {
  assert.equal(liveMarginPass([]), null);
  assert.equal(liveMarginPass([{ role: "tool", content: "not json" }]), null);
  assert.equal(liveMarginPass([said("user"), tool(MAP_REQUIREMENTS_TOOL, { ok: true })]), null);
});

test("another tool in the same turn does not block the pass", () => {
  const other = tool("read_job_posting", { ok: true, title: "TSE Intern" });
  const pass = liveMarginPass([said("user"), other, TABLE, LIST]);
  assert.ok(pass);
});

test("the margin needs a collapsed panel, a wide window and a pass", () => {
  const pass = liveMarginPass([said("user"), TABLE, LIST]);
  assert.equal(marginShown({ collapsed: true, narrow: false, pass }), true);
  assert.equal(marginShown({ collapsed: false, narrow: false, pass }), false);
  assert.equal(marginShown({ collapsed: true, narrow: true, pass }), false);
  assert.equal(marginShown({ collapsed: true, narrow: false, pass: null }), false);
});

test("a card points at its table's quote and at what its rewrites replace", () => {
  const quotes = marginQuotes({
    key: "req-0",
    dismissKey: "req:comfortable with sql",
    heading: "Comfortable with SQL",
    requirement: {
      requirement: "Comfortable with SQL",
      status: "partly_in_resume",
      resumeQuote: "Designed order and menu schemas in PostgreSQL",
      note: null,
    },
    actions: [
      {
        id: "a1",
        kind: "edit",
        title: "t",
        where: null,
        requirement: null,
        why: null,
        before: "- Designed order and menu schemas in PostgreSQL",
        after: "- ...",
        asks: [],
        appliable: true,
        reason: null,
      },
    ],
  });
  assert.deepEqual(quotes, [
    "Designed order and menu schemas in PostgreSQL",
    "- Designed order and menu schemas in PostgreSQL",
  ]);
});

test("a row with no quote and no rewrite points at nothing", () => {
  const quotes = marginQuotes({
    key: "req-1",
    dismissKey: "req:able to commit three days a week",
    heading: "Able to commit three days a week",
    requirement: {
      requirement: "Able to commit three days a week",
      status: "off_resume",
      resumeQuote: null,
      note: null,
    },
    actions: [],
  });
  assert.deepEqual(quotes, []);
});

test("an applied rewrite is marked by what it wrote, not by what it replaced", () => {
  const action = {
    id: "a1",
    kind: "edit" as const,
    title: "t",
    where: null,
    requirement: null,
    why: null,
    before: "- old line",
    after: "- new line",
    asks: [],
    appliable: true,
    reason: null,
  };
  assert.deepEqual(appliedQuotes(action), ["- new line"]);
  assert.deepEqual(appliedQuotes({ ...action, after: null }), []);
});
