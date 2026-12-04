"use client";

import type { ReactNode } from "react";
import type { CollapsedNote } from "@/lib/editor-collapse";
import { MessageCircle, PanelLeftOpen, Sparkles } from "lucide-react";

/**
 * The chrome that floats over the preview once the left panel is collapsed: the way
 * into the conversation, the newest thing the assistant said, and the composer.
 *
 * It is laid over the preview rather than beside it, so the resume is the whole window
 * and the conversation is a thin layer on top of it. That only works if the layer gets
 * out of the way: the wrapper takes no pointer events at all, and only the boxes inside
 * it do. Everything the preview itself offers -- scrolling, selecting a line, the zoom
 * toolbar -- keeps working underneath with nothing re-plumbed.
 *
 * **One column, bottom up: the chat button, then whatever is being said, then the
 * composer.** The button used to be a link in the note's own top corner, which put the
 * only way into the conversation inside the thing it was a way out of -- so it vanished
 * whenever the note did, which is every quiet moment and the whole of a phone. Above
 * the column it is in the same place whatever else is on screen.
 *
 * The note shows ONE message. Not a short transcript, not the last few: a reader who
 * wants the thread presses the button above it. Three lines is the cap
 * (`line-clamp-3`), which is about as much as can sit over somebody's resume without
 * becoming the page.
 */

type Props = {
  /**
   * Opens the conversation, and is the one control this layer is built around. On a
   * desktop that is the panel coming back on its chat tab; on a phone it is the window
   * swapping over to the thread. Absent only if there were nowhere to go, because a
   * control that opens nothing is worse than none.
   */
  onOpenThread?: () => void;
  /** The word on the button. Short -- it sits in a pill over someone's resume. */
  threadText: string;
  /** Its accessible name and tooltip: the full phrase `threadText` is short for. */
  threadLabel: string;
  /**
   * Hands the panel back exactly as it was left -- on the Typst tab, usually, since
   * that is where the editing happens. A corner glyph, not a labelled control: it is
   * the desktop's "undo the collapse", and the reader has seen that panel. Absent on a
   * phone, which has no panel to restore.
   *
   * It is NOT the same promise as `onOpenThread`, which is why both exist: one lands
   * where you were, the other lands on the conversation.
   */
  onRestorePanel?: () => void;
  /** The restore glyph's accessible name and tooltip. */
  restoreLabel: string;
  /**
   * The newest thing said -- by either side -- already stripped of markdown. Null
   * draws no card. Its `key` is the turn and the speaker, which is what the entrance
   * animation keys off; see `latestNote`.
   */
  note: CollapsedNote | null;
  /**
   * A turn is running. Drawn as a line above the note where there is one, because
   * while a turn streams the note IS the turn and there would otherwise be nothing to
   * say that it is still going -- and as a single pulsing dot on the chat button where
   * there is not, which is a phone, or any width while a run's card holds the slot.
   * Those are exactly the moments the button is the only evidence the question went
   * anywhere.
   */
  busy: boolean;
  busyLabel: string;
  /** The composer, built by the shell so both mounts share one draft. */
  composer: ReactNode;
  /**
   * A card that has to be watched or acted on rather than read, drawn in place of the
   * note because it is both newer and the thing that needs answering. Three things land
   * here:
   *
   * - **The import's progress** (`ImportProgressOverlay`), whenever a run is live or
   *   unfinished. This view is where an upload arrives, so this is the only place that
   *   card is seen at all unless the reader goes looking for the panel.
   * - **The tailor pass** (`TailorProgressOverlay`), on the same terms and for the same
   *   reason. Its finished card is also the way to the suggestions it wrote, which are
   *   in the thread rather than on it.
   * - **The usage refusal**, and only where there is no panel to open instead (see
   *   `panelDemanded`).
   */
  card?: ReactNode;
};

export default function CollapsedChatOverlay({
  onOpenThread,
  threadText,
  threadLabel,
  onRestorePanel,
  restoreLabel,
  note,
  busy,
  busyLabel,
  composer,
  card,
}: Props) {
  // Only ever drawn for words there are. A card outranks it, and `busy` alone
  // does NOT raise it: on a phone, where `note` is always null, that put an
  // otherwise empty box back over the resume for the length of every turn --
  // which is the crowding this view was split in two to stop. With no note to
  // carry it, `busy` goes to the button instead.
  const noteShown = !card && note !== null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {onRestorePanel ? (
        <button
          type="button"
          onClick={onRestorePanel}
          aria-label={restoreLabel}
          title={restoreLabel}
          data-testid="collapsed-restore"
          className="pointer-events-auto absolute left-3 top-3 flex size-8 items-center justify-center rounded-md border border-rule bg-paper text-muted-foreground shadow-sm transition hover:text-foreground"
        >
          <PanelLeftOpen className="size-4" aria-hidden="true" />
        </button>
      ) : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 px-4 pb-4">
        {/* Top of the column and left-aligned to the composer's own edge, in a row
            of the column's width, so the whole layer reads as one stack with one
            margin rather than as a control floating beside another. */}
        {onOpenThread ? (
          <div className="flex w-full max-w-[38rem] justify-start">
            <button
              type="button"
              onClick={onOpenThread}
              aria-label={threadLabel}
              title={threadLabel}
              data-testid="collapsed-expand"
              data-busy={busy && !noteShown ? "true" : undefined}
              className="editor-expand-thread pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rule bg-paper px-2.5 py-1.5 text-xs font-medium text-foreground shadow-sm coarse:px-3 coarse:py-2"
            >
              <MessageCircle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{threadText}</span>
              {/* One dot, no text -- the label already names the destination and a
                  second phrase in this pill would wrap it. */}
              {busy && !noteShown ? (
                <span className="editor-expand-pip" aria-hidden="true" />
              ) : null}
            </button>
          </div>
        ) : null}
        {card ? <div className="pointer-events-auto w-full max-w-[38rem]">{card}</div> : null}
        {noteShown ? (
          /* Keyed by the turn and speaker, so the card plays its entrance once when
             the other side starts talking and then holds still for the whole stream.
             Keying it by the text would strobe it every 50ms flush. */
          <div
            key={note?.key ?? "idle"}
            data-role={note?.role ?? "assistant"}
            data-streaming={busy && note?.role === "assistant" ? "true" : undefined}
            className="editor-collapsed-note pointer-events-auto shadow-md"
          >
            {/* The spinner-ish line only while a turn runs. The row is gone
                entirely otherwise: it used to carry the link into the thread,
                which now sits above this card where it does not depend on
                there being a note at all. */}
            {busy ? (
              <div className="flex items-center gap-1.5">
                <Sparkles
                  className="size-3.5 shrink-0 animate-pulse text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="text-xs text-muted-foreground">{busyLabel}</span>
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
