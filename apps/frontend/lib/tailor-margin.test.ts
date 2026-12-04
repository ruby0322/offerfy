import assert from "node:assert/strict";
import test from "node:test";

import { MAP_REQUIREMENTS_TOOL, PROPOSE_ACTIONS_TOOL } from "./tailor-actions";
import {
  appliedQuotes,
  liveMarginPass,
  marginQuotes,
  marginShown,
  type MarginMessage,
} from "./tailor-margin";

function tool(name: string, result: unknown): MarginMessage {
  return { role: "tool", content: JSON.stringify({ name, arguments: {}, result }) };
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

test("the next thing the person says takes it away", () => {
  assert.equal(liveMarginPass([said("user"), TABLE, LIST, said("user", "改第二項")]), null);
});

test("a table with no suggestions yet draws on its own", () => {
  const pass = liveMarginPass([said("user"), TABLE]);
  assert.ok(pass);
  assert.equal(pass.list, null);
  assert.equal(pass.map.items.length, 2);
});

test("an older pass behind a turn boundary is not resurrected", () => {
  const messages = [said("user"), TABLE, LIST, said("user"), said("assistant", "好")];
  assert.equal(liveMarginPass(messages), null);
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

test("a second list in one turn is left standalone, as the thread pairs it", () => {
  // `pairTailorCards` folds only the FIRST list after a table; a second has no
  // table of its own, so the margin has nothing to draw it against.
  assert.equal(liveMarginPass([said("user"), TABLE, LIST, LIST]), null);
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
  const base = { collapsed: true, narrow: false, runMode: "done" as const, pass };
  assert.equal(marginShown(base), true);
  assert.equal(marginShown({ ...base, collapsed: false }), false);
  assert.equal(marginShown({ ...base, narrow: true }), false);
  assert.equal(marginShown({ ...base, pass: null }), false);
});

test("only a finished run draws cards -- not a running, stale or failed one", () => {
  // The two tools are not the tailor's alone: the chat agent is told it may call
  // them too, so the run row is the only thing that can say a PASS happened.
  const pass = liveMarginPass([said("user"), TABLE, LIST]);
  const base = { collapsed: true, narrow: false, pass };
  assert.equal(marginShown({ ...base, runMode: "done" }), true);
  assert.equal(marginShown({ ...base, runMode: "running" }), false);
  assert.equal(marginShown({ ...base, runMode: "stale" }), false);
  assert.equal(marginShown({ ...base, runMode: "failed" }), false);
  assert.equal(marginShown({ ...base, runMode: undefined }), false);
});

test("a chat turn's own suggestions, written after the run, are not the margin's", () => {
  // The chat agent is told it may call BOTH tools, so a later turn can write a
  // complete, pairable pass of its own. That is the case the count exists for: a
  // lone `propose` after a user message is already refused, because `tableBefore`
  // finds no table to pair it with.
  const messages = [said("user"), TABLE, LIST, said("user", "改第二項"), TABLE, LIST];
  assert.equal(liveMarginPass(messages, 3), null);
  // Without a count on the snapshot there is nothing to bound it with, and the
  // mode gate is the only guard left.
  assert.ok(liveMarginPass(messages, null));
});

test("the run's own rows are inside the count, so the pass still draws", () => {
  const pass = liveMarginPass([said("user"), TABLE, LIST], 3);
  assert.ok(pass);
  assert.equal(pass.list?.items.length, 1);
});

test("a count that still covers the pass survives the assistant's closing line", () => {
  const pass = liveMarginPass([said("user"), TABLE, LIST, said("assistant", "對過了")], 4);
  assert.ok(pass);
  assert.equal(pass.list?.items.length, 1);
});

test("a card points at its table's quote and at what its rewrites replace", () => {
  const quotes = marginQuotes({
    key: "req-0",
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
