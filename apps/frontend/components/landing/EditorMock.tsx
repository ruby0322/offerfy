"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Send, Sparkles } from "lucide-react";
import EmployerLogo from "@/components/jobs/EmployerLogo";
import {
  BULLET_AFTER,
  BULLET_BEFORE,
  JOBS,
  RESUME,
  buildScript,
  frameAt,
  sameFrame,
  scriptDuration,
  streamTokens,
  wrapElapsed,
  type MarkedToken,
  type MockEntry,
  type MockFrame,
  type MockRequirement,
} from "./mock-script";

function subscribeReducedMotion(onStoreChange: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function reducedMotionSnapshot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The shapes the requirement table marks its three states with. Same glyphs,
 *  for the same reason: they differ in fill, not in colour, because a
 *  requirement the resume does not answer is a fact about the document and
 *  not a mark against the person. */
const REQ_MARKS: Record<MockRequirement["status"], string> = {
  in_resume: "●",
  partly_in_resume: "◐",
  not_in_resume: "○",
};

/** A line of the resume, with the runs a posting can match marked. */
function Tokens({ tokens, lit }: { tokens: MarkedToken[]; lit: Set<string> }) {
  return (
    <>
      {tokens.map((token, i) => (
        <span key={token.text}>
          {i > 0 ? <span className="landing-mock-sep"> &middot; </span> : null}
          <span
            className="landing-mock-token"
            data-lit={token.id && lit.has(token.id) ? "true" : "false"}
          >
            {token.text}
          </span>
        </span>
      ))}
    </>
  );
}

/** An entry's heading row and its bullets. The dates sit against the right edge. */
function Entry({ entry }: { entry: MockEntry }) {
  return (
    <>
      <div className="landing-mock-entry">
        <strong>{entry.title}</strong>
        <span>{entry.dates}</span>
      </div>
      {entry.org ? <p className="landing-mock-org">{entry.org}</p> : null}
      {entry.bullets.map((bullet) => (
        <p className="landing-mock-bullet" key={bullet}>
          <span className="landing-mock-marker" />
          <span>{bullet}</span>
        </p>
      ))}
    </>
  );
}

/**
 * The hero's editor mockup, playing the loop described in `mock-script.ts`.
 *
 * It draws the editor as it now opens: the whole window is the resume, and the
 * conversation is a layer floating over it -- the single newest thing said and
 * the composer pill. That is `CollapsedChatOverlay` over `EditorPreview`, and
 * on a phone it is the only editor there is, which is why this mock no longer
 * has a phone shape of its own: the real app stopped having one.
 *
 * It has no frame of its own either. There is no card here, no title bar and
 * no window chrome: just the page and whatever is floating over it, because
 * the hero lays this layer behind the copy and lets the right edge of the
 * screen crop it, and anything drawing its own border would announce itself
 * as a mockup rather than as the product. What went with the chrome was the
 * header's saved indicator -- the only thing in here that said an edit was
 * being written back -- so the floating card says it instead, in the row
 * where it already says it is working.
 *
 * Three things float, one at a time, and they are three real surfaces rather
 * than three drawings: the collapsed chat, a tailor run against one posting,
 * and that posting's row in the tracker. Their words are the product's own --
 * `editor.reqStatus*`, `editor.tailorRun*`, `dashboard.group*` -- so none of
 * this can drift from what the app says without a message key going missing.
 *
 * This component decides nothing about the animation: it reads a frame and
 * draws it. The frame at 0ms is the finished state of the first run, which is
 * what the server renders and what a reduced-motion viewer keeps, so the page
 * makes its point before and without any movement.
 */
export default function EditorMock() {
  const tEditor = useTranslations("editor");
  const tMock = useTranslations("landing.mock");
  const tDash = useTranslations("dashboard");

  const prompt = tMock("chatPrompt");
  const reply = tMock("chatReply");
  const stream = useMemo(() => streamTokens(reply), [reply]);
  const len = useMemo(
    () => ({ promptChars: prompt.length, replyTokens: stream.tokens.length }),
    [prompt, stream],
  );
  const total = useMemo(() => scriptDuration(buildScript(len)), [len]);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    reducedMotionSnapshot,
    () => false,
  );
  const [liveFrame, setFrame] = useState<MockFrame>(() => frameAt(0, len));
  const [onScreen, setOnScreen] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef(0);

  // Off-screen is the common case once anyone scrolls, and the old mock kept
  // its interval running for the life of the page either way.
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => setOnScreen(entries.some((entry) => entry.isIntersecting)),
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => setTabHidden(document.visibilityState === "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  // Reduced motion gets the poster — the same frame the server rendered.
  // Derived here rather than pushed back through an effect, so turning the
  // preference on cannot cascade a second render.
  const poster = useMemo(() => frameAt(0, len), [len]);
  const frame = reducedMotion ? poster : liveFrame;

  const running = onScreen && !tabHidden && !reducedMotion;

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Clamped so returning to a backgrounded tab resumes where it paused
      // instead of jumping several loops ahead on one enormous delta.
      const delta = Math.min(now - last, 250);
      last = now;
      // `wrapElapsed`, not `% total`: past the first run time folds around
      // the carousel alone, so the generic edit never plays a second time.
      elapsedRef.current = wrapElapsed(elapsedRef.current + delta, len);
      const next = frameAt(elapsedRef.current, len);
      // Most frames are identical to the last one; returning `prev` lets React
      // bail out instead of re-rendering at 60fps.
      setFrame((prev) => (sameFrame(prev, next) ? prev : next));
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [running, total, len]);

  const typed = prompt.slice(0, frame.promptChars);
  const streamed = stream.tokens.slice(0, frame.replyTokens).join(stream.sep);
  const noteText = frame.note === "user" ? prompt : streamed;

  const job = frame.job >= 0 ? JOBS[frame.job] : null;
  const read = job ? job.requirements.slice(0, frame.rows) : [];
  // What the posting has matched so far, and therefore what is lit on the
  // page. It stays lit through the tracker: those lines are why the posting
  // is in it.
  const lit = new Set(read.map((req) => req.keyword).filter(Boolean) as string[]);
  const statusLabel = (status: MockRequirement["status"]) =>
    status === "in_resume"
      ? tEditor("reqStatusInResume")
      : status === "partly_in_resume"
        ? tEditor("reqStatusPartly")
        : tEditor("reqStatusNotInResume");

  return (
    <div className="landing-mock" aria-hidden="true" ref={rootRef}>
      {/* One page, cropped by the screen rather than by a window. What runs
          under the floating layer is read through it, which is the whole
          point of that layer being translucent. */}
      <div className="landing-mock-page">
        <p className="landing-mock-name">{RESUME.name}</p>
        <p className="landing-mock-contact">
          <Tokens tokens={RESUME.contact} lit={lit} />
        </p>

        <p className="landing-mock-section">{tMock("skills")}</p>
        <p className="landing-mock-skills">
          <Tokens tokens={RESUME.skills} lit={lit} />
        </p>

        <p className="landing-mock-section">{tMock("experience")}</p>
        <div className="landing-mock-entry">
          <strong>{RESUME.current.title}</strong>
          <span>{RESUME.current.dates}</span>
        </div>
        <p className="landing-mock-org">{RESUME.current.org}</p>
        {/* The rewritten line. Both versions share one grid cell, so the cell
            is always as tall as the longer of the two and the swap cannot
            reflow the page under the chat. */}
        <p
          className="landing-mock-bullet landing-mock-swap"
          data-lit={frame.highlight ? "true" : "false"}
        >
          <span className="landing-mock-marker" />
          <span className="landing-mock-stack">
            <span className="landing-mock-cell" data-shown={frame.updated ? "false" : "true"}>
              {BULLET_BEFORE}
            </span>
            <span className="landing-mock-cell" data-shown={frame.updated ? "true" : "false"}>
              {BULLET_AFTER}
            </span>
          </span>
        </p>
        {RESUME.current.bullets.map((bullet) => (
          <p className="landing-mock-bullet" key={bullet}>
            <span className="landing-mock-marker" />
            <span>{bullet}</span>
          </p>
        ))}
        <Entry entry={RESUME.past} />

        <p className="landing-mock-section">{tMock("projects")}</p>
        <Entry entry={RESUME.project} />

        <p className="landing-mock-section">{tMock("education")}</p>
        <div className="landing-mock-entry">
          <strong>{RESUME.education.school}</strong>
          <span>{RESUME.education.dates}</span>
        </div>
        <p className="landing-mock-org">{RESUME.education.degree}</p>
      </div>

      <div className="landing-mock-float">
        {job ? (
          <div className="landing-mock-card" key={`${frame.job}-${frame.stage}`}>
            <div className="landing-mock-job">
              <EmployerLogo company={job.company} size="sm" />
              <span className="landing-mock-jobtext">
                <span className="landing-mock-jobtitle">{job.title}</span>
                <span className="landing-mock-jobmeta">
                  {job.company} &middot; {job.location}
                </span>
              </span>
              {frame.stage === "track" ? (
                <span className="landing-mock-chip" data-state={frame.tracked}>
                  {frame.tracked === "applied"
                    ? tDash("groupApplied")
                    : tDash("groupInterviewing")}
                </span>
              ) : null}
            </div>

            {frame.stage === "tailor" ? (
              <>
                <p className="landing-mock-runline">
                  {frame.busy ? (
                    <Sparkles className="landing-mock-spark" />
                  ) : null}
                  {frame.busy ? tEditor("tailorRunWorking") : tEditor("tailorRunDone")}
                </p>
                <div className="landing-mock-reqs">
                  {read.map((req) => (
                    <div className="landing-mock-req" key={req.text} data-status={req.status}>
                      <span className="landing-mock-reqmark">{REQ_MARKS[req.status]}</span>
                      <span className="landing-mock-reqtext">{req.text}</span>
                      <span className="landing-mock-reqstatus">{statusLabel(req.status)}</span>
                      {/* The whole reason the carousel exists: the one thing
                          this resume cannot answer, left empty, with what the
                          product does about it instead of writing it in. */}
                      {req.status === "not_in_resume" ? (
                        <span className="landing-mock-reqnote">{tMock("gapNote")}</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : (
          <>
            {frame.note === "none" ? null : (
              <div
                /* Keyed by the speaker, so the card plays its entrance once
                   when the other side starts talking and then holds still for
                   the whole stream. Keyed by the text it would strobe every
                   tick. */
                key={frame.note}
                className="landing-mock-note"
                data-role={frame.note}
                data-streaming={frame.busy && frame.note === "assistant" ? "true" : undefined}
              >
                <div className="landing-mock-noterow">
                  {/* Two states in one slot, and the second is the only honest
                      signal in here that an edit is being written back: the
                      real editor shows no compile indicator anywhere, it shows
                      the document saving. This mock used to say it in a header
                      it no longer has. */}
                  {frame.busy || frame.saving ? (
                    <>
                      <Sparkles className="landing-mock-spark" />
                      <span>{frame.saving ? tEditor("saving") : tEditor("working")}</span>
                    </>
                  ) : null}
                  <span className="landing-mock-thread">{tEditor("panelOpenThread")}</span>
                </div>
                <p className="landing-mock-notetext">{noteText}</p>
              </div>
            )}
            <div className="landing-mock-pill">
              <span className="landing-mock-pilltext" data-empty={typed ? "false" : "true"}>
                {typed || tEditor("floatingPlaceholder")}
                {frame.composing ? <span className="landing-mock-caret" /> : null}
              </span>
              {/* Send, and nothing else. The real composer has a model
                  picker and an attach button either side of it, but that
                  picker is a sparkle *and the model's name* -- drop the name
                  to fit this pill and what is left is a glyph that means
                  nothing to anyone who has not used the editor. Two of those
                  beside the one control that does read is noise, in the spot
                  the eye lands on. */}
              <span className="landing-mock-pillrow">
                <span className="landing-mock-send">
                  <Send />
                </span>
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
