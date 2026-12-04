/**
 * The hero mockup's animation, as data.
 *
 * The component is a dumb renderer: it asks `frameAt` what the mock should look
 * like at some number of milliseconds into the loop and draws exactly that. The
 * timeline lives here so it can be tested without a DOM, and so the order of
 * cause and effect is checkable rather than a thing you have to watch for.
 *
 * What it draws is the editor as it now opens: the resume is the whole window
 * and the conversation is a layer floating over it (`CollapsedChatOverlay`).
 * There is no source pane and no diff in that view, so there is none here --
 * the chain the loop plays is the one a reader of that window actually sees. A
 * person types into the pill, their words become the one card over the page,
 * the answer streams into it, the edit saves, and the resume itself changes
 * with the rewritten line banded the way the preview bands a changed field.
 *
 * That is the first run, and it plays once. What follows it is the carousel:
 * one real posting at a time, each going job card -> the requirements the
 * posting states, checked off against this resume one at a time with the line
 * each one matches lighting up on the page -> the requirement this resume does
 * not meet, named and left empty -> the same posting in the tracker, moving
 * from applied to interviewing.
 *
 * The third beat is the one the carousel exists for. Every resume tool claims
 * it tailors; the question a reader actually has is whether it will put words
 * in their mouth to do it. So every job ends on a requirement that was NOT
 * written in, in the editor's own `not_in_resume` row, next to what the
 * product does instead -- add it if it is true. A frame of the thing declining
 * to invent is worth more than a sentence claiming it is honest.
 *
 * The first run does not come back. Someone who has watched the generic edit
 * once does not need it again, and the postings are the part worth looping.
 */

export type MockPhase =
  // The first run: a line of the resume rewritten in chat.
  | "poster"
  | "ask"
  | "send"
  | "stream"
  | "compile"
  | "swap"
  | "hold"
  // One posting's turn in the carousel.
  | "job"
  | "match"
  | "gap"
  | "apply"
  | "interview"
  | "rest";

/** Phases of the first run, in the order it plays them. */
export const PHASES: MockPhase[] = [
  "poster",
  "ask",
  "send",
  "stream",
  "compile",
  "swap",
  "hold",
];

/** Phases of one posting's turn, in order. */
export const JOB_PHASES: MockPhase[] = ["job", "match", "gap", "apply", "interview", "rest"];

/**
 * Which layer is floating over the page.
 *
 * Three surfaces, because the product has three and the loop is showing all
 * of them: the editor's own collapsed chat, the tailor run against one
 * posting, and that posting's row in the tracker.
 */
export type MockStage = "chat" | "tailor" | "track";

/** Where a posting has got to. The tracker's own two live states. */
export type MockTracked = "none" | "applied" | "interviewing";

// Per-token rates for the two phases that write text out.
export const TYPE_MS = 42;
export const STREAM_MS = 55;

// Fixed phase lengths.
export const POSTER_MS = 2800;
export const SEND_MS = 450;
export const COMPILE_MS = 800;
export const SWAP_MS = 300;
export const HOLD_MS = 2000;

// One posting's turn. `MATCH_MS` is per requirement the resume already
// answers, because those are read one at a time; the gap gets a step of its
// own and the longest hold of the three working steps, since it is the one
// frame in here that is making an argument rather than reporting a state.
export const JOB_MS = 900;
export const MATCH_MS = 750;
export const GAP_MS = 1900;
export const APPLY_MS = 1100;
export const INTERVIEW_MS = 1500;
export const REST_MS = 800;

export type Step = { phase: MockPhase; ms: number };

/**
 * A requirement the posting states, and what this resume says about it.
 *
 * `status` is the editor's own `RequirementStatus`, and the labels come from
 * the same `editor.reqStatus*` messages the real table uses -- there is no
 * second vocabulary for the landing page to drift out of sync with.
 *
 * `keyword` is the id of the thing on the page that answers it, and a
 * requirement that has one must light it: `mock-script.test.ts` fails if an
 * id here is not on the resume, because a highlight pointing at nothing is
 * exactly the kind of mock that tells a lie nobody notices. A requirement
 * with no keyword is the gap, and there is one per posting.
 */
export type MockRequirement = {
  text: string;
  status: "in_resume" | "partly_in_resume" | "not_in_resume";
  keyword?: string;
};

export type MockJob = {
  /** As `EMPLOYER_MARKS` keys it, so the logo resolves. */
  company: string;
  /** What the employer calls the role, as the catalogue carries it. */
  title: string;
  location: string;
  requirements: MockRequirement[];
};

/**
 * The postings in the carousel.
 *
 * All three are real, were open when this was written, and were posted on
 * Offerfy's own Threads account -- the titles and locations are the
 * catalogue's, and the requirements are the ones those postings state. That
 * matters more than it looks: the gap at the end of each cycle is a claim
 * about a real posting and a real resume, so it has to be the truth about
 * both. `RESUME` below is the resume being read, and every `in_resume` row
 * here points at a line of it.
 */
export const JOBS: MockJob[] = [
  {
    company: "NVIDIA",
    title: "AI Computing Software Developer - New College Graduate 2027",
    location: "Taiwan, Taipei",
    requirements: [
      { text: "Python", status: "in_resume", keyword: "python" },
      { text: "Taipei", status: "in_resume", keyword: "taipei" },
      { text: "PyTorch, LLM inference", status: "not_in_resume" },
    ],
  },
  {
    company: "Appier",
    title: "Technical Solution Engineer (Greater China Region)",
    location: "Taipei, Taiwan",
    requirements: [
      { text: "SQL", status: "in_resume", keyword: "postgres" },
      { text: "Web debugging", status: "partly_in_resume", keyword: "typescript" },
      { text: "GTM, AppsFlyer or Adjust", status: "not_in_resume" },
    ],
  },
  {
    company: "Trend Micro",
    title: "【新鮮人募集！】 Software Engineer",
    location: "Taipei",
    requirements: [
      { text: "Python", status: "in_resume", keyword: "python" },
      { text: "Linux", status: "partly_in_resume", keyword: "docker" },
      { text: "Java or Go", status: "not_in_resume" },
    ],
  },
];

/** Token counts for the two phases whose length depends on the copy. */
export type MockLengths = {
  promptChars: number;
  replyTokens: number;
};

export type Stream = { tokens: string[]; sep: string };

/**
 * Split a reply into the units it streams in.
 *
 * English streams word by word, which is roughly what the real chat looks like
 * flushing deltas every 50ms. Chinese has no spaces, so splitting on them
 * yields one token and the whole reply would appear in a single tick; those
 * stream character by character instead. The 8x test holds because a
 * space-separated sentence averages ~6 characters per word, so words*8 always
 * clears its own length, while a CJK line never does.
 */
export function streamTokens(text: string): Stream {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length * 8 < text.length) {
    return { tokens: Array.from(text), sep: "" };
  }
  return { tokens: words, sep: " " };
}

export function buildScript(len: MockLengths): Step[] {
  return [
    { phase: "poster", ms: POSTER_MS },
    { phase: "ask", ms: Math.max(1, len.promptChars) * TYPE_MS },
    { phase: "send", ms: SEND_MS },
    { phase: "stream", ms: Math.max(1, len.replyTokens) * STREAM_MS },
    { phase: "compile", ms: COMPILE_MS },
    { phase: "swap", ms: SWAP_MS },
    { phase: "hold", ms: HOLD_MS },
  ];
}

/**
 * One posting's turn. The match step is as long as the posting has
 * requirements this resume already answers, so a job with more to check off
 * takes longer to check off rather than reading faster.
 */
export function buildJobScript(job: MockJob): Step[] {
  const matched = job.requirements.filter((req) => req.status !== "not_in_resume").length;
  return [
    { phase: "job", ms: JOB_MS },
    { phase: "match", ms: Math.max(1, matched) * MATCH_MS },
    { phase: "gap", ms: GAP_MS },
    { phase: "apply", ms: APPLY_MS },
    { phase: "interview", ms: INTERVIEW_MS },
    { phase: "rest", ms: REST_MS },
  ];
}

export function scriptDuration(script: Step[]): number {
  return script.reduce((total, step) => total + step.ms, 0);
}

/** How long one pass through every posting takes. */
export function carouselDuration(): number {
  return JOBS.reduce((total, job) => total + scriptDuration(buildJobScript(job)), 0);
}

/**
 * `elapsed` folded back into the range the loop actually occupies.
 *
 * The first run is outside the fold, which is the whole point: past it, time
 * wraps around the carousel alone and the generic edit never plays again. The
 * component keeps a running total and hands it to this so the number stays
 * bounded over a tab left open for a week; `frameAt` folds the same way, so
 * either of them can be called with a raw elapsed.
 */
export function wrapElapsed(elapsed: number, len: MockLengths): number {
  const first = scriptDuration(buildScript(len));
  if (elapsed < first) return Math.max(0, elapsed);
  return first + ((elapsed - first) % carouselDuration());
}

/**
 * Who the one floating card belongs to, or that there is no card at all.
 *
 * "none" is the editor as a fresh session opens it -- nothing said yet, just
 * the resume and an empty pill. The loop passes through it while the prompt is
 * being typed, which is also what makes the card's entrance mean something
 * when the turn starts.
 */
export type MockSpeaker = "none" | "user" | "assistant";

export type MockFrame = {
  phase: MockPhase;
  /** How many characters of the prompt are in the pill. */
  promptChars: number;
  /** How many reply tokens are on the card. */
  replyTokens: number;
  /** Whose words the card is showing, if any. */
  note: MockSpeaker;
  /** The pill is being typed into. */
  composing: boolean;
  /** A turn is running: the card carries the working line. */
  busy: boolean;
  /** The edit has landed in the file and is being written back. */
  saving: boolean;
  /** The rewritten line is banded, the way the preview bands a changed field. */
  highlight: boolean;
  /** The page shows the rewritten bullet. */
  updated: boolean;
  /** Which of the product's three surfaces is floating over the page. */
  stage: MockStage;
  /** Index into `JOBS`, or -1 during the first run. */
  job: number;
  /** How many of the posting's requirements have been read so far. */
  rows: number;
  /** Where the tracker has this posting. */
  tracked: MockTracked;
};

function phaseAt(script: Step[], elapsed: number): { phase: MockPhase; progress: number; ms: number } {
  let start = 0;
  for (const step of script) {
    if (elapsed < start + step.ms) {
      return { phase: step.phase, progress: (elapsed - start) / step.ms, ms: step.ms };
    }
    start += step.ms;
  }
  const last = script[script.length - 1];
  return { phase: last.phase, progress: 1, ms: last.ms };
}

/**
 * What the mock looks like `elapsed` ms into the loop.
 *
 * `frameAt(0, …)` is the poster: the finished resume with the answer that
 * changed it still floating over the page. That is what the server renders,
 * what the first client paint shows, and what a viewer who asked for reduced
 * motion keeps -- so the claim the page makes is legible without a single
 * frame of movement.
 */
export function frameAt(elapsed: number, len: MockLengths): MockFrame {
  const script = buildScript(len);
  const total = scriptDuration(script);
  const at = wrapElapsed(elapsed <= 0 ? 0 : elapsed, len);
  if (at >= total) return carouselFrameAt(at - total);
  const { phase, progress } = phaseAt(script, at);

  /**
   * The resting frame: nothing in the pill, the answer on the card, the resume
   * as the answer left it. Every phase below is this with the things that have
   * not happened yet taken back out.
   */
  const base: MockFrame = {
    phase,
    promptChars: 0,
    replyTokens: len.replyTokens,
    note: "assistant",
    composing: false,
    busy: false,
    saving: false,
    highlight: false,
    updated: true,
    stage: "chat",
    job: -1,
    rows: 0,
    tracked: "none",
  };

  switch (phase) {
    case "poster":
      return base;
    case "ask":
      return {
        ...base,
        // progress never reaches 1 inside its own phase, so scale by one
        // extra character: the last one lands in the final slice instead of
        // never at all, and `send` then holds the finished line.
        promptChars: Math.min(len.promptChars, Math.floor(progress * (len.promptChars + 1))),
        replyTokens: 0,
        note: "none",
        composing: true,
        updated: false,
      };
    case "send":
      // The pill empties into the card: what was being typed is now the newest
      // thing said, and the turn is running under it.
      return { ...base, replyTokens: 0, note: "user", busy: true, updated: false };
    case "stream":
      return {
        ...base,
        replyTokens: Math.min(len.replyTokens, Math.ceil(progress * len.replyTokens)),
        busy: true,
        updated: false,
      };
    case "compile":
      // The answer is finished and the edit it describes is being written back.
      // The page has not caught up yet, which is the real gap: a compile takes
      // about a second, and the only thing that says so is the saved status.
      return { ...base, saving: true, updated: false };
    case "swap":
    case "hold":
      return { ...base, highlight: true };
    default:
      // A carousel phase cannot reach here: `frameAt` hands those to
      // `carouselFrameAt` before this switch. The arm is for the compiler,
      // which cannot see that split.
      return base;
  }
}

/**
 * One posting's turn, `at` ms into the carousel.
 *
 * The page keeps the edit the first run made -- `updated` stays true and the
 * band is long gone -- because this is the same resume being read against one
 * posting after another, not a new document each time.
 */
function carouselFrameAt(at: number): MockFrame {
  let t = at;
  let index = 0;
  for (; index < JOBS.length - 1; index += 1) {
    const ms = scriptDuration(buildJobScript(JOBS[index]));
    if (t < ms) break;
    t -= ms;
  }
  const job = JOBS[index];
  const matched = job.requirements.filter((req) => req.status !== "not_in_resume").length;
  const { phase, progress } = phaseAt(buildJobScript(job), t);

  const base: MockFrame = {
    phase,
    promptChars: 0,
    replyTokens: 0,
    note: "none",
    composing: false,
    busy: false,
    saving: false,
    highlight: false,
    updated: true,
    stage: "tailor",
    job: index,
    rows: 0,
    tracked: "none",
  };

  switch (phase) {
    case "job":
      // The card alone, before it has read anything. Without this beat the
      // rows are already there when the posting arrives and nothing in the
      // sequence says they came from it.
      return base;
    case "match":
      // Requirements land one at a time, and each one lights what answers it.
      // `ceil` rather than `floor`: the first row should be up as soon as the
      // step starts, or the card sits empty for 750ms.
      return { ...base, busy: true, rows: Math.min(matched, Math.ceil(progress * matched)) };
    case "gap":
      return { ...base, rows: job.requirements.length };
    case "apply":
      return { ...base, stage: "track", rows: job.requirements.length, tracked: "applied" };
    case "interview":
    case "rest":
      return { ...base, stage: "track", rows: job.requirements.length, tracked: "interviewing" };
    default:
      return base;
  }
}

export function sameFrame(a: MockFrame, b: MockFrame): boolean {
  return (
    a.phase === b.phase &&
    a.promptChars === b.promptChars &&
    a.replyTokens === b.replyTokens &&
    a.note === b.note &&
    a.composing === b.composing &&
    a.busy === b.busy &&
    a.saving === b.saving &&
    a.highlight === b.highlight &&
    a.updated === b.updated &&
    a.stage === b.stage &&
    a.job === b.job &&
    a.rows === b.rows &&
    a.tracked === b.tracked
  );
}

// The resume the mock shows. It stays English in every locale: it is a Typst
// resume aimed at an English-language tech posting, and translating the body
// would make the preview a thing no user would ever produce. The section
// headings are not here -- those are the editor's own furniture as far as a
// reader is concerned, so they come from `landing.mock` and are translated.
export const BULLET_BEFORE =
  "worked on the resume editor and helped out with other projects";
export const BULLET_AFTER =
  "built a Typst resume editor with live PDF preview and chat that edits the same file";
export const BULLET_ATS = "added ATS checks on the compiled PDF — parseability, not hireability";

export type MockEntry = {
  title: string;
  org: string;
  dates: string;
  /** Bullets under the entry, in order. */
  bullets: string[];
};

/**
 * One page of resume, which is what the collapsed editor gives the window.
 *
 * The old mock showed a single job, because a half-width pane had room for a
 * section heading and two bullets and nothing else. A full page has to hold up
 * as a page: the parts under the floating chat are read through it, so they are
 * real entries rather than grey bars, and the dates line up down the right
 * edge the way every resume template puts them.
 */
/**
 * A run of the resume's text that a requirement can point at.
 *
 * `id` is what a `MockRequirement.keyword` names. Only the tokens a posting
 * might answer carry one -- the rest are here to be read, not matched.
 */
export type MarkedToken = { text: string; id?: string };

/** Every id the page can light, for the test that keeps the two in step. */
export function resumeKeywords(): string[] {
  return [...RESUME.contact, ...RESUME.skills]
    .map((token) => token.id)
    .filter((id): id is string => Boolean(id));
}

export const RESUME: {
  name: string;
  contact: MarkedToken[];
  /** The job the edit rewrites. Its first bullet is the one that swaps. */
  current: MockEntry;
  past: MockEntry;
  project: MockEntry;
  education: { school: string; degree: string; dates: string };
  skills: MarkedToken[];
} = {
  name: "Chen Yi-An",
  contact: [
    { text: "yian@example.com" },
    { text: "github.com/yian" },
    // A posting's location is a requirement like any other, and it is the
    // one the catalogue matched on in the first place.
    { text: "Taipei", id: "taipei" },
  ],
  current: {
    title: "Software Engineer",
    org: "Offerfy",
    dates: "Jan 2025 — Present",
    bullets: [BULLET_ATS],
  },
  past: {
    title: "Backend Intern",
    org: "Cascade Labs",
    dates: "Jun 2024 — Dec 2024",
    bullets: ["kept a FastAPI service answering under load by gating in-flight work below the pool"],
  },
  project: {
    title: "typst-resume-kit",
    org: "",
    dates: "2024",
    bullets: ["a template pack that compiles to one file, which is all most resume tooling takes"],
  },
  education: {
    school: "National Taiwan University",
    degree: "B.S. Computer Science",
    dates: "2021 — 2025",
  },
  // The page puts these under the contact line rather than at the foot of the
  // document, which is where a resume usually ends up carrying them. Not a
  // style preference: the hero crops the page a few hundred pixels down, and
  // a requirement that lights a line nobody can see has checked off nothing.
  skills: [
    { text: "Python", id: "python" },
    { text: "TypeScript", id: "typescript" },
    { text: "FastAPI" },
    { text: "PostgreSQL", id: "postgres" },
    { text: "Typst" },
    { text: "Docker", id: "docker" },
  ],
};
