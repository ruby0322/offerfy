import assert from "node:assert/strict";
import test from "node:test";
import type { ChatMessage } from "./api";
import {
  latestNote,
  loadPanelCollapsed,
  panelDemanded,
  plainText,
  savePanelCollapsed,
} from "./editor-collapse";

/** A sessionStorage that lives in this process, plus one that refuses to work. */
function stubStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    read: () => Object.fromEntries(data),
  };
}

function withStorage(store: unknown, run: () => void) {
  const had = "sessionStorage" in globalThis;
  const previous = (globalThis as Record<string, unknown>).sessionStorage;
  (globalThis as Record<string, unknown>).sessionStorage = store;
  try {
    run();
  } finally {
    if (had) (globalThis as Record<string, unknown>).sessionStorage = previous;
    else delete (globalThis as Record<string, unknown>).sessionStorage;
  }
}

const said = (role: ChatMessage["role"], content: string): ChatMessage => ({ role, content });

test("plainText unwraps the inline markers", () => {
  assert.equal(plainText("**先講成果**，再講做法"), "先講成果，再講做法");
  assert.equal(plainText("改了 `experience[1].bullets`"), "改了 experience[1].bullets");
  assert.equal(plainText("看 [說明](https://example.com) 一下"), "看 說明 一下");
  assert.equal(plainText("## 標題\n\n內文"), "標題 內文");
  assert.equal(plainText("- 第一條\n- 第二條"), "第一條 第二條");
  assert.equal(plainText("> 引用"), "引用");
});

test("plainText drops a fenced block rather than printing its fence", () => {
  assert.equal(plainText("改好了：\n```typst\n#let x = 1\n```\n要看嗎"), "改好了： 要看嗎");
});

test("plainText leaves bare asterisks and underscores alone", () => {
  // Typst source and maths both carry these. Half-unwrapping them would be
  // worse than leaving them: the reader at least recognises their own text.
  assert.equal(plainText("2 * 3 = 6"), "2 * 3 = 6");
  assert.equal(plainText("snake_case_name"), "snake_case_name");
});

test("latestNote prefers the turn in flight", () => {
  const messages = [said("user", "改一下"), said("assistant", "改好了")];
  assert.equal(latestNote(messages, "正在改"), "正在改");
});

test("latestNote takes the newest assistant line and ignores the rest", () => {
  const messages = [
    said("assistant", "第一輪"),
    said("user", "再改"),
    said("assistant", "第二輪"),
    said("tool", '{"name":"edit_resume"}'),
  ];
  assert.equal(latestNote(messages, null), "第二輪");
});

test("latestNote walks past a turn that only called tools", () => {
  const messages = [said("assistant", "說過的話"), said("assistant", "   ")];
  assert.equal(latestNote(messages, null), "說過的話");
});

test("latestNote is null with nothing said yet", () => {
  assert.equal(latestNote([], null), null);
  assert.equal(latestNote([said("user", "嗨")], ""), null);
});

test("panelDemanded opens only for the cards that are buttons", () => {
  assert.equal(panelDemanded({}), false);
  assert.equal(panelDemanded({ usageRefused: true }), true);
  assert.equal(panelDemanded({ importRunning: true }), true);
  assert.equal(panelDemanded({ tailorRunning: true }), true);
});

test("the panel starts collapsed when nothing has been stored", () => {
  withStorage(stubStorage(), () => {
    assert.equal(loadPanelCollapsed("r1"), true);
  });
});

test("only an explicit 0 reads as expanded", () => {
  withStorage(stubStorage({ "offerfy:editor-collapsed:r1": "0" }), () => {
    assert.equal(loadPanelCollapsed("r1"), false);
  });
  withStorage(stubStorage({ "offerfy:editor-collapsed:r1": "1" }), () => {
    assert.equal(loadPanelCollapsed("r1"), true);
  });
});

test("the stored flag is per resume", () => {
  withStorage(stubStorage({ "offerfy:editor-collapsed:r1": "0" }), () => {
    assert.equal(loadPanelCollapsed("r1"), false);
    assert.equal(loadPanelCollapsed("r2"), true);
  });
});

test("a round trip through the store keeps the answer", () => {
  const store = stubStorage();
  withStorage(store, () => {
    savePanelCollapsed("r1", false);
    assert.equal(loadPanelCollapsed("r1"), false);
    savePanelCollapsed("r1", true);
    assert.equal(loadPanelCollapsed("r1"), true);
  });
});

test("a store that throws still collapses rather than blowing up", () => {
  // Private mode. Collapsed is the default, so the unreadable case has to land
  // on collapsed too -- falling back to expanded would make a broken store look
  // like a deliberate choice to open the panel.
  const hostile = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("denied");
    },
  };
  withStorage(hostile, () => {
    assert.equal(loadPanelCollapsed("r1"), true);
    assert.doesNotThrow(() => savePanelCollapsed("r1", false));
  });
});
