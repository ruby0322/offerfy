import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildJobScript,
  buildScript,
  carouselDuration,
  frameAt,
  JOB_PHASES,
  JOBS,
  PHASES,
  RESUME,
  resumeKeywords,
  sameFrame,
  scriptDuration,
  streamTokens,
  wrapElapsed,
  type MockFrame,
  type MockLengths,
} from "./mock-script";
import { EMPLOYER_MARKS } from "../employer-marks";

function copy(locale: string): { prompt: string; reply: string } {
  const path = join(import.meta.dirname, "..", "..", "messages", `${locale}.json`);
  const messages = JSON.parse(readFileSync(path, "utf8"));
  const mock = messages.landing.mock;
  return { prompt: mock.chatPrompt, reply: mock.chatReply };
}

function lengths(locale: string): MockLengths {
  const { prompt, reply } = copy(locale);
  return { promptChars: prompt.length, replyTokens: streamTokens(reply).tokens.length };
}

const EN = lengths("en");

/** Every frame of one loop, sampled finely enough to catch a single phase. */
function sweep(len: MockLengths, stepMs = 10): MockFrame[] {
  const total = scriptDuration(buildScript(len));
  const frames: MockFrame[] = [];
  for (let t = 0; t < total; t += stepMs) {
    frames.push(frameAt(t, len));
  }
  return frames;
}

test("the script plays every phase exactly once, in order", () => {
  const script = buildScript(EN);
  assert.deepEqual(
    script.map((step) => step.phase),
    PHASES,
  );
  assert.equal(new Set(script.map((step) => step.phase)).size, script.length);
  for (const step of script) {
    assert.ok(step.ms > 0, `${step.phase} has no duration`);
  }
});

test("the poster shows the answer still floating over the finished page", () => {
  // This is the server-rendered frame, the first client paint, and the frame a
  // reduced-motion viewer keeps forever, so it has to carry the claim on its
  // own: a resume, and a conversation over it that just changed it.
  const poster = frameAt(0, EN);
  assert.equal(poster.phase, "poster");
  assert.equal(poster.note, "assistant");
  assert.equal(poster.replyTokens, EN.replyTokens);
  assert.equal(poster.updated, true);
  assert.equal(poster.busy, false);
  assert.equal(poster.composing, false);
  // The pill is empty, because the words that were typed into it are the
  // answer's subject now. A poster holding a half-sent prompt would be a
  // picture of an editor mid-keystroke.
  assert.equal(poster.promptChars, 0);
});

test("the page never updates before the answer has finished arriving", () => {
  for (const frame of sweep(EN)) {
    if (frame.phase === "poster" || !frame.updated) continue;
    assert.equal(
      frame.replyTokens,
      EN.replyTokens,
      `${frame.phase} changed the page with ${frame.replyTokens}/${EN.replyTokens} tokens streamed`,
    );
    assert.equal(frame.busy, false, `${frame.phase} changed the page mid-turn`);
    assert.equal(frame.saving, false, `${frame.phase} changed the page before the save landed`);
  }
});

test("the band outlives the swap and rests only once the loop does", () => {
  // The bug this guards: dropping the highlight on the exact beat the page
  // changes cuts the only visual tie between the answer and the resume.
  const banded = sweep(EN).filter((frame) => frame.highlight);
  assert.ok(banded.length > 0);
  for (const frame of banded) {
    assert.ok(
      frame.phase === "swap" || frame.phase === "hold",
      `${frame.phase} is banded without having just changed the page`,
    );
    assert.equal(frame.updated, true);
  }
  assert.equal(frameAt(0, EN).highlight, false);
});

test("the card shows one speaker at a time, in the order they spoke", () => {
  const spoken = sweep(EN).map((frame) => `${frame.phase}:${frame.note}`);
  const order: string[] = [];
  for (const entry of spoken) {
    if (order.at(-1) !== entry) order.push(entry);
  }
  assert.deepEqual(order, [
    "poster:assistant",
    "ask:none",
    "send:user",
    "stream:assistant",
    "compile:assistant",
    "swap:assistant",
    "hold:assistant",
  ]);
});

test("nothing streams or lands out of turn", () => {
  for (const frame of sweep(EN)) {
    // While the prompt is being typed it is in the pill and nowhere else: a
    // card of any kind over a half-typed prompt is a turn that never started.
    if (frame.promptChars > 0) {
      assert.equal(frame.note, "none", "a card was up mid-prompt");
      assert.equal(frame.replyTokens, 0, "a reply streamed mid-prompt");
    }
    if (frame.replyTokens > 0 && frame.phase !== "poster") {
      assert.equal(frame.note, "assistant", "a reply streamed onto somebody else's card");
    }
    if (frame.saving) {
      assert.equal(frame.replyTokens, EN.replyTokens, "the file was written mid-reply");
    }
  }
});

test("text only ever grows within a phase", () => {
  const frames = sweep(EN, 5);
  for (let i = 1; i < frames.length; i += 1) {
    const prev = frames[i - 1];
    const next = frames[i];
    if (prev.phase !== next.phase) continue;
    assert.ok(next.promptChars >= prev.promptChars, `prompt went backwards in ${next.phase}`);
    assert.ok(next.replyTokens >= prev.replyTokens, `reply went backwards in ${next.phase}`);
  }
});

test("each writing phase finishes its own text", () => {
  const frames = sweep(EN, 1);
  const last = (phase: string) => frames.filter((frame) => frame.phase === phase).at(-1);
  assert.equal(last("ask")?.promptChars, EN.promptChars);
  assert.equal(last("stream")?.replyTokens, EN.replyTokens);
});

test("the loop is long enough to read and short enough to watch", () => {
  for (const locale of ["en", "zh-TW", "zh-CN"]) {
    const total = scriptDuration(buildScript(lengths(locale)));
    assert.ok(total > 8_000, `${locale} loop is only ${total}ms`);
    assert.ok(total < 16_000, `${locale} loop runs ${total}ms`);
  }
});

test("the finished state rests longer than any single step of getting there", () => {
  const script = buildScript(EN);
  const resting = script.filter((step) => step.phase === "poster" || step.phase === "hold");
  const working = script.filter((step) => step.phase !== "poster" && step.phase !== "hold");
  const longestRest = Math.max(...resting.map((step) => step.ms));
  const longestWork = Math.max(...working.map((step) => step.ms));
  assert.ok(longestRest >= longestWork, `rest ${longestRest}ms vs work ${longestWork}ms`);
});

test("replies stream by word in English and by character in Chinese", () => {
  const en = streamTokens(copy("en").reply);
  assert.equal(en.sep, " ");
  assert.ok(en.tokens.length > 4, "English reply did not split into words");
  assert.ok(en.tokens.every((token) => !token.includes(" ")));

  for (const locale of ["zh-TW", "zh-CN"]) {
    const zh = streamTokens(copy(locale).reply);
    assert.equal(zh.sep, "", `${locale} reply would stream in one tick`);
    assert.ok(zh.tokens.length > 8, `${locale} reply split into ${zh.tokens.length} tokens`);
  }
});

test("joining the streamed tokens reproduces the reply", () => {
  for (const locale of ["en", "zh-TW", "zh-CN"]) {
    const reply = copy(locale).reply;
    const { tokens, sep } = streamTokens(reply);
    assert.equal(tokens.join(sep), reply.trim().replace(/\s+/g, sep === " " ? " " : ""));
  }
});

test("sameFrame tells identical frames from neighbouring ones", () => {
  assert.equal(sameFrame(frameAt(0, EN), frameAt(1, EN)), true);
  const mid = Math.floor(scriptDuration(buildScript(EN)) / 2);
  assert.equal(sameFrame(frameAt(0, EN), frameAt(mid, EN)), false);
});

test("the carousel wraps instead of running off the end", () => {
  const first = scriptDuration(buildScript(EN));
  const round = carouselDuration();
  assert.equal(sameFrame(frameAt(first + round, EN), frameAt(first, EN)), true);
  assert.equal(sameFrame(frameAt(first + round * 4 + 25, EN), frameAt(first + 25, EN)), true);
});

/**
 * The generic edit is an opening, not a chorus.
 *
 * Someone who has watched a bullet get rewritten once does not need to watch
 * it again, and the postings are the part that is worth looping -- so time
 * folds around the carousel alone and never lands back in the first run.
 */
test("the first run plays once and never comes back", () => {
  const first = scriptDuration(buildScript(EN));
  const round = carouselDuration();
  for (const later of [first, first + 10, first + round * 3 + 1234, first + round * 50]) {
    assert.ok(wrapElapsed(later, EN) >= first, `${later}ms folded back into the first run`);
    assert.notEqual(frameAt(later, EN).stage, "chat", `${later}ms is back in the chat`);
    assert.equal(frameAt(later, EN).job >= 0, true);
  }
  // And everything before it still is the first run, in order.
  for (const early of [0, 100, first - 1]) {
    assert.equal(frameAt(early, EN).stage, "chat");
    assert.equal(frameAt(early, EN).job, -1);
  }
});

/**
 * The claim each cycle makes about a real posting has to be true of the
 * resume it is read against, and the one that matters is the last row: a
 * requirement the document does not answer, left empty. A cycle with nothing
 * missing would be the fabrication this whole sequence exists to rule out,
 * and a cycle with nothing matched would be a posting nobody would apply to.
 */
test("every posting has something matched and something missing", () => {
  assert.ok(JOBS.length >= 2, "a carousel of one is not a carousel");
  for (const job of JOBS) {
    const missing = job.requirements.filter((req) => req.status === "not_in_resume");
    const matched = job.requirements.filter((req) => req.status !== "not_in_resume");
    assert.equal(missing.length, 1, `${job.company} names ${missing.length} gaps`);
    assert.ok(matched.length >= 1, `${job.company} matched nothing`);
    // The gap is last, because it is what the cycle rests on.
    assert.equal(
      job.requirements[job.requirements.length - 1].status,
      "not_in_resume",
      `${job.company} does not end on its gap`,
    );
    assert.ok(job.title.length > 0 && job.location.length > 0, `${job.company} is half a posting`);
  }
});

/**
 * A highlight that points at nothing is the kind of mock that lies without
 * anybody noticing: the row says the resume answers this, and the page shows
 * no such thing. The ids are the join between the two, so they are checked.
 */
test("every matched requirement lights something that is on the page", () => {
  const onPage = new Set(resumeKeywords());
  for (const job of JOBS) {
    for (const req of job.requirements) {
      if (req.status === "not_in_resume") {
        assert.equal(req.keyword, undefined, `${job.company} lights a line for a gap`);
        continue;
      }
      assert.ok(req.keyword, `${job.company}: "${req.text}" matches nothing on the page`);
      assert.ok(onPage.has(req.keyword), `${job.company}: no "${req.keyword}" on the resume`);
    }
  }
});

/** The logo is the first thing read on the card, and a monogram where a
 *  known employer's mark should be reads as a broken image. */
test("every employer in the carousel has a mark", () => {
  for (const job of JOBS) {
    assert.ok(EMPLOYER_MARKS[job.company], `no mark for ${job.company}`);
  }
});

test("a posting's turn plays every beat exactly once, in order", () => {
  for (const job of JOBS) {
    const script = buildJobScript(job);
    assert.deepEqual(script.map((step) => step.phase), JOB_PHASES);
    for (const step of script) {
      assert.ok(step.ms > 0, `${step.phase} has no duration`);
    }
  }
});

/** Every frame of one posting's turn. */
function jobSweep(index: number, stepMs = 10): MockFrame[] {
  const first = scriptDuration(buildScript(EN));
  const before = JOBS.slice(0, index).reduce(
    (total, job) => total + scriptDuration(buildJobScript(job)),
    0,
  );
  const own = scriptDuration(buildJobScript(JOBS[index]));
  const frames: MockFrame[] = [];
  for (let t = 0; t < own; t += stepMs) {
    frames.push(frameAt(first + before + t, EN));
  }
  return frames;
}

test("a posting arrives before anything is said about it, and rows only grow", () => {
  for (let index = 0; index < JOBS.length; index += 1) {
    const frames = jobSweep(index);
    assert.ok(frames.every((frame) => frame.job === index), "a cycle drifted onto another job");
    assert.equal(frames[0].rows, 0, "the rows were up before the posting");
    let seen = 0;
    for (const frame of frames) {
      assert.ok(frame.rows >= seen, `rows went backwards in ${frame.phase}`);
      seen = frame.rows;
    }
    assert.equal(seen, JOBS[index].requirements.length, "a requirement never arrived");
  }
});

/**
 * The tracker is the last beat, and it only runs forwards: applied, then
 * interviewing. It is also the one beat that must not start early -- a
 * posting shown as applied while the run is still reading it would be
 * claiming the product applied on somebody's behalf, which it does not do.
 */
test("the tracker comes last and only moves forwards", () => {
  const order = ["none", "applied", "interviewing"];
  for (let index = 0; index < JOBS.length; index += 1) {
    let seen = 0;
    for (const frame of jobSweep(index)) {
      const at = order.indexOf(frame.tracked);
      assert.ok(at >= seen, `the tracker went backwards in ${frame.phase}`);
      seen = at;
      if (frame.tracked !== "none") {
        assert.equal(frame.stage, "track", "a status chip outside the tracker");
        assert.equal(
          frame.rows,
          JOBS[index].requirements.length,
          "the posting was tracked before it had been read",
        );
      }
    }
    assert.equal(seen, 2, "a posting never reached interviewing");
  }
});

/** The page keeps the edit the first run made: one resume, read against one
 *  posting after another, not a fresh document each time. */
test("the carousel never un-edits the page", () => {
  for (let index = 0; index < JOBS.length; index += 1) {
    for (const frame of jobSweep(index)) {
      assert.equal(frame.updated, true, `the page reverted in ${frame.phase}`);
      assert.equal(frame.note, "none", `a chat card floated over ${frame.phase}`);
      assert.equal(frame.composing, false);
    }
  }
});

/**
 * The page is read through a translucent card, so the parts of it nobody is
 * meant to look at still have to be a resume. This is the cheap version of
 * that: every entry carries its own dates and at least one bullet, so no
 * section can quietly become a heading with nothing under it.
 */
test("the resume on the page is a whole one", () => {
  for (const entry of [RESUME.current, RESUME.past, RESUME.project]) {
    assert.ok(entry.title.length > 0, "an entry has no title");
    assert.ok(entry.dates.length > 0, `${entry.title} has no dates`);
    assert.ok(entry.bullets.length > 0, `${entry.title} has no bullets`);
    for (const bullet of entry.bullets) {
      assert.ok(bullet.length > 20, `a bullet under ${entry.title} is a stub`);
    }
  }
  assert.ok(RESUME.name.length > 0);
  assert.ok(RESUME.contact.some((token) => token.text.includes("@")));
  assert.ok(RESUME.education.school.length > 0);
  assert.ok(RESUME.skills.length >= 4, "the skills line is not a line");
});
