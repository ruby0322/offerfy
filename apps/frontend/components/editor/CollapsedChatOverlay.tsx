"use client";

import type { ReactNode } from "react";
import type { CollapsedNote } from "@/lib/editor-collapse";
import { MessageCircle, PanelLeftOpen, Sparkles } from "lucide-react";

/**
 * The chrome that floats over the preview once the left panel is collapsed: the button
 * that brings the panel back, the newest thing the assistant said, and the composer.
 *
 * It is laid over the preview rather than beside it, so the resume is the whole window
 * and the conversation is a thin layer on top of it. That only works if the layer gets
 * out of the way: the wrapper takes no pointer events at all, and only the three boxes
 * inside it do. Everything the preview itself offers -- scrolling, selecting a line,
 * the zoom toolbar -- keeps working underneath with nothing re-plumbed.
 *
 * The note shows ONE message. Not a short transcript, not the last few: a reader who
 * wants the thread opens the panel, and the button to do that is in the note's own
 * corner. Three lines is the cap (`line-clamp-3`), which is about as much as can sit
 * over somebody's resume without becoming the page.
 */

type Props = {
  /**
   * Opens the conversation. On a desktop that is the panel coming back beside the
   * resume; on a phone it is the window swapping over to the thread. Absent only if
   * there were nowhere to go, because a control that opens nothing is worse than none.
   */
  onExpand?: () => void;
  /** The accessible name and the tooltip: a full phrase, not the button's word. */
  expandLabel: string;
  /**
   * The word on the button, where it has one (`expandKind: "thread"`). Short — it
   * sits in a pill over someone's resume, beside the composer — which is why it
   * is not `expandLabel`: "Chat" is the right button and the wrong accessible name.
   */
  expandText?: string;
  /**
   * What the button promises, which decides whether it is a glyph or a labelled
   * control.
   *
   * `"panel"` is the desktop's: a panel icon, icon-only, in the top corner — the
   * reader has seen the panel and is asking for it back. `"thread"` is the phone's,
   * which is drawn above the composer instead (see the render), and it
   * carries `expandLabel` as visible text. A lone speech bubble on a phone would be
   * the only route to a conversation the reader has never seen, and an icon cannot
   * say that the resume is about to be replaced rather than covered.
   */
  expandKind?: "panel" | "thread";
  /**
   * A turn is running and no note is being drawn to show it — the phone's case. The
   * button is then the only evidence the question went anywhere, so it carries the
   * sign of life the note would otherwise have.
   */
  expandBusy?: boolean;
  /**
   * Opens the thread: brings the panel back AND puts it on the chat tab, which is
   * not the same thing as `onExpand`. The corner button restores the panel to
   * whatever tab the reader left it on -- Typst, usually, since that is the default.
   * This link is a promise about where it lands, so it keeps its own callback rather
   * than sharing one that would sometimes open the source editor instead.
   *
   * Absent on a phone, where there is no panel and no tab strip.
   */
  onOpenThread?: () => void;
  /**
   * The newest thing said -- by either side -- already stripped of markdown. Null
   * draws no card. Its `key` is the turn and the speaker, which is what the entrance
   * animation keys off; see `latestNote`.
   */
  note: CollapsedNote | null;
  /**
   * A turn is running. Drawn as a line above the note, because while a turn streams the
   * note IS the turn and there would otherwise be nothing to say that it is still
   * going.
   */
  busy: boolean;
  busyLabel: string;
  /** Opens the thread from the note's corner -- the same place the reader is looking. */
  openThreadLabel: string;
  /** The composer, built by the shell so both mounts share one draft. */
  composer: ReactNode;
  /**
   * A card that has to be watched or acted on rather than read, drawn in place of the
   * note because it is both newer and the thing that needs answering. Two things land
   * here:
   *
   * - **The import's progress** (`ImportProgressOverlay`), whenever a run is live or
   *   unfinished. This view is where an upload arrives, so this is the only place that
   *   card is seen at all unless the reader goes looking for the panel.
   * - **The usage refusal**, and only where there is no panel to open instead (see
   *   `panelDemanded`).
   */
  card?: ReactNode;
};

export default function CollapsedChatOverlay({
  onExpand,
  expandLabel,
  expandText,
  expandKind = "panel",
  expandBusy,
  onOpenThread,
  note,
  busy,
  busyLabel,
  openThreadLabel,
  composer,
  card,
}: Props) {
  const expand = onExpand ? (
    <button
      type="button"
      onClick={onExpand}
      aria-label={expandLabel}
      title={expandLabel}
      data-testid="collapsed-expand"
      data-kind={expandKind}
      data-busy={expandBusy ? "true" : undefined}
      className={
        expandKind === "thread"
          ? "editor-expand-thread pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rule bg-paper px-2.5 py-1.5 text-xs font-medium text-foreground shadow-sm coarse:px-3 coarse:py-2"
          : "pointer-events-auto absolute left-3 top-3 flex size-8 items-center justify-center rounded-md border border-rule bg-paper text-muted-foreground shadow-sm transition hover:text-foreground"
      }
    >
      {expandKind === "thread" ? (
        <>
          <MessageCircle className="size-3.5 shrink-0" aria-hidden="true" />
          {/* A word, not just the icon: see `expandKind`. */}
          <span>{expandText ?? expandLabel}</span>
          {/* A turn is running somewhere the reader cannot see. One dot,
              no text -- the label already names the destination and a
              second phrase in a corner pill would wrap it. */}
          {expandBusy ? <span className="editor-expand-pip" aria-hidden="true" /> : null}
        </>
      ) : (
        <PanelLeftOpen className="size-4" aria-hidden="true" />
      )}
    </button>
  ) : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {/* The desktop's corner glyph only. The phone's pill is in the bottom
          column instead: the preview's own toolbar is sticky at the top and,
          at 390px, its download button and zoom stepper already reach past
          where a labelled pill would sit. Down here it clears them, it sits
          with the composer as one chat cluster, and it is in reach of a
          thumb rather than diagonally across the screen from one. */}
      {expandKind === "panel" ? expand : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 px-4 pb-4">
        {card ? <div className="pointer-events-auto w-full max-w-[38rem]">{card}</div> : null}
        {!card && (note || busy) ? (
          /* Keyed by the turn and speaker, so the card plays its entrance once when
             the other side starts talking and then holds still for the whole stream.
             Keying it by the text would strobe it every 50ms flush. */
          <div
            key={note?.key ?? "idle"}
            data-role={note?.role ?? "assistant"}
            data-streaming={busy && note?.role === "assistant" ? "true" : undefined}
            className="editor-collapsed-note pointer-events-auto shadow-md"
          >
            {/* The header row at all only when it has something in it. On a
                phone there is no thread to open, so with no turn running there
                is nothing here, and an empty flex row would still take its
                gap and push the sentence down. */}
            {busy || onOpenThread ? (
            <div className="flex items-center gap-1.5">
              {/* The spinner-ish line only while a turn runs. Idle, the row is
                  the one link: a lone icon with a gap after it reads as a
                  label whose text failed to load. */}
              {busy ? (
                <>
                  <Sparkles
                    className="size-3.5 shrink-0 animate-pulse text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="text-xs text-muted-foreground">{busyLabel}</span>
                </>
              ) : null}
              {/* Full-strength ink, not the muted grey a header link would
                  normally take: it sits in the card's most faded band, and the
                  mask takes it back down to about where muted would have
                  landed. Styled quieter than this it stops reading as a
                  control at all. */}
              {onOpenThread ? (
                <button
                  type="button"
                  onClick={onOpenThread}
                  className="ml-auto shrink-0 text-xs text-foreground underline underline-offset-2 hover:text-clay"
                >
                  {openThreadLabel}
                </button>
              ) : null}
            </div>
            ) : null}
            {note ? (
              /* While the answer is still arriving, the box is anchored to the BOTTOM
                 of the text rather than the top (see the CSS): past three lines a
                 head-clamped card stops moving, and a stream you cannot watch is the
                 thing this card exists to show. */
              <p className="editor-collapsed-note-text">{note.text}</p>
            ) : null}
          </div>
        ) : null}
        {/* Left-aligned to the composer's own edge, in a row of the column's
            width, so the two chat controls share a margin instead of one
            being centred over the other. */}
        {expandKind === "thread" && expand ? (
          <div className="flex w-full max-w-[38rem] justify-start">{expand}</div>
        ) : null}
        {/* No box of its own: the pill inside carries the shape and the glow,
            and a second surface behind it would show as corners around it. */}
        <div className="editor-collapsed-composer pointer-events-auto">{composer}</div>
      </div>
    </div>
  );
}
