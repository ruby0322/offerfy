"use client";

import type { ReactNode } from "react";
import type { CollapsedNote } from "@/lib/editor-collapse";
import { PanelLeftOpen, Sparkles } from "lucide-react";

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
   * Brings the panel back. Absent where there is no panel to bring back -- on a phone
   * this view is the whole editor -- and then neither the corner button nor the link in
   * the note is drawn, because a control that opens nothing is worse than no control.
   */
  onExpand?: () => void;
  expandLabel: string;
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
  onOpenThread,
  note,
  busy,
  busyLabel,
  openThreadLabel,
  composer,
  card,
}: Props) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {onExpand ? (
        <button
          type="button"
          onClick={onExpand}
          aria-label={expandLabel}
          title={expandLabel}
          className="pointer-events-auto absolute left-3 top-3 flex size-8 items-center justify-center rounded-md border border-rule bg-paper text-muted-foreground shadow-sm transition hover:text-foreground"
        >
          <PanelLeftOpen className="size-4" aria-hidden="true" />
        </button>
      ) : null}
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
        {/* No box of its own: the pill inside carries the shape and the glow,
            and a second surface behind it would show as corners around it. */}
        <div className="editor-collapsed-composer pointer-events-auto">{composer}</div>
      </div>
    </div>
  );
}
