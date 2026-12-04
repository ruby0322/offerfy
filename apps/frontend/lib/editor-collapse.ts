// The editor's collapsed left panel: whether it is collapsed, what the one
// message floating over the preview says, and when something in flight has to
// pull the panel back open.
//
// sessionStorage, not localStorage, and keyed per resume -- the same choice
// `editor-tab` makes, for the same reason: a reload keeps the shape you were
// working in, a brand new session starts from the default rather than from a
// choice you made weeks ago. Collapsing also deliberately does NOT change the
// remembered tab, so expanding again lands you back where you were.

import type { ChatMessage } from "@/lib/api";

const collapsedKey = (id: string) => `offerfy:editor-collapsed:${id}`;

/**
 * Collapsed is the default, so an absent key and an unreadable store both mean
 * collapsed. Only an explicit "0" -- someone who opened the panel and left it open --
 * reads as expanded. That asymmetry is the whole point: the editor should open on the
 * resume, and the panel is what you ask for.
 */
export function loadPanelCollapsed(id: string): boolean {
  try {
    return sessionStorage.getItem(collapsedKey(id)) !== "0";
  } catch {
    return true;
  }
}

export function savePanelCollapsed(id: string, collapsed: boolean) {
  try {
    sessionStorage.setItem(collapsedKey(id), collapsed ? "1" : "0");
  } catch {
    /* storage can be unavailable in private mode */
  }
}

/**
 * Markdown as one run of readable text.
 *
 * The thread renders the real thing through `MarkdownBody`. The floating card is three
 * lines over someone's resume, so it takes the words without the syntax: a stray `**`
 * or `###` clamped mid-sentence reads as a rendering bug rather than as emphasis.
 * Deliberately shallow -- it unwraps the inline markers and drops leading block ones,
 * and leaves anything it does not recognise alone.
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s{0,3}[-*+]\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1$2")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * What the card over the preview shows: the newest thing *said*, by either side.
 *
 * Either side is the point. This used to answer with the newest ASSISTANT line, which
 * meant that the moment you pressed send -- your words appended, no token back yet --
 * the card went on showing the PREVIOUS answer. You could not see what you had just
 * asked, and the thing you could see was a reply to something else. It read as broken,
 * and it was.
 *
 * So: a turn in flight wins, because its text is still arriving and is by definition
 * newer than anything stored; otherwise the newest message, whoever said it. Tool rows
 * are skipped -- they are the edit checkpoints, and they say what changed in a form the
 * thread renders and this card cannot.
 *
 * `key` identifies the turn and the speaker, NOT the text, which is what lets the card
 * animate once when the speaker changes and then sit still while tokens arrive. It
 * deliberately does not change when a finished answer lands in `messages` and the
 * streaming copy goes away: those are the same words twice, and re-running the entrance
 * on them is a flicker on text that never moved.
 *
 * Returns null when nothing has been said, which is a fresh resume and also the first
 * moment of a turn, before the user's own line has been appended.
 */
export type CollapsedNote = {
  key: string;
  role: "user" | "assistant";
  text: string;
};

/** The turn being shown, as the id of the newest thing the user said. */
function currentTurn(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "user") return messages[i].id ?? String(i);
  }
  return "";
}

export function latestNote(
  messages: ChatMessage[],
  streamingText?: string | null,
): CollapsedNote | null {
  const turn = currentTurn(messages);
  const streaming = streamingText ? plainText(streamingText) : "";
  if (streaming) return { key: `assistant:${turn}`, role: "assistant", text: streaming };
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role !== "assistant" && message.role !== "user") continue;
    const text = plainText(message.content);
    // An assistant row with no prose is a turn that only called tools. Keep
    // walking: the sentence the reader wants is the one before it.
    if (!text) continue;
    return { key: `${message.role}:${turn}`, role: message.role, text };
  }
  return null;
}

/**
 * Whether something on screen needs the panel back.
 *
 * The floating card carries words. It cannot carry a button, and the usage refusal is
 * nothing but buttons -- sign in, settings. It is rare enough that opening the panel on
 * it costs the reader nothing, and leaving it behind a collapsed panel would strand the
 * turn.
 *
 * **Both of the long runs used to be on this list and neither is any more.** They were
 * the worst fit for the rule, and in the same way. An upload lands in the editor with
 * the panel collapsed, so "open the panel" meant every new account's first sight of the
 * product was the resume being taken away from them. A tailor pass is worse still: it
 * opens on a resume written for a posting, runs for sixty to ninety seconds, and the
 * rule took the document away for all of it -- to show a list of four ticks. On a phone
 * neither showed anything at all and the page read as hung.
 *
 * Each has a card the collapsed view carries itself now -- `ImportProgressOverlay` and
 * `TailorProgressOverlay` -- which is the shape this rule was reaching for in the first
 * place. A run that needs a button gets it there: retry and resume for the import, run
 * again and "see the suggestions" for the pass. That last one is the point. The
 * suggestions really are in the panel, so the finished card is a door to them rather
 * than a thing that kicks it open mid-run.
 *
 * A compile error is NOT here either: it already draws over the preview itself, so it is
 * in front of the reader either way. Nor is an edit checkpoint -- an undo you may never
 * use would open the panel on almost every turn and there would be no collapsed view
 * left.
 */
export function panelDemanded(state: { usageRefused?: boolean }): boolean {
  return Boolean(state.usageRefused);
}
