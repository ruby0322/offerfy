"use client";

import type { ReactNode } from "react";
import { FileText } from "lucide-react";

/**
 * The thread as the whole window, which is what a phone gets instead of a pane
 * beside the resume.
 *
 * **It is a swap, not a layer.** A phone had the resume with the chat floating
 * over it and no way to reach the transcript at all -- the single clamped line
 * of `latestNote` was the entire conversation it could show. Stacking the
 * thread on top of that, or bringing the tab strip along with it, is three or
 * four things fighting over 390 pixels. So the resume and the conversation are
 * two views and this is the second one: the thread, its composer, and one
 * control back.
 *
 * **No tab strip.** Typst source, the fields table, templates, settings and
 * history are all here on a desktop and none of them is usable at this width;
 * a row of six triggers would cost a line of the transcript to advertise five
 * places not worth going. The resume and the conversation are the two things a
 * phone does.
 */
type Props = {
  /** Names the view. The resume's own title is in the header above this. */
  title: string;
  /** The word on the way back. Labelled, not a lone glyph: it is the only exit. */
  backLabel: string;
  /** Its accessible name and tooltip: the full phrase `backLabel` is short for. */
  backTitle: string;
  onBack: () => void;
  /** `EditorChatPanel`, which brings its own scroll container and composer. */
  children: ReactNode;
};

export default function NarrowChatView({
  title,
  backLabel,
  backTitle,
  onBack,
  children,
}: Props) {
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col" data-testid="narrow-chat-view">
      {/* Thin on purpose -- every row here is a row of transcript the reader
          does not get -- but a real bar rather than something floating: a
          control hovering over a scrolling thread covers the messages it is
          meant to sit beside. */}
      <div className="flex shrink-0 items-center gap-2 border-b border-rule px-3 py-1.5">
        <span className="min-w-0 flex-1 truncate text-sm font-medium tracking-tight text-foreground">
          {title}
        </span>
        <button
          type="button"
          onClick={onBack}
          aria-label={backTitle}
          title={backTitle}
          data-testid="narrow-chat-back"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rule bg-sheet px-2.5 py-1 text-xs font-medium text-foreground coarse:px-3 coarse:py-1.5"
        >
          <FileText className="size-3.5" aria-hidden="true" />
          {backLabel}
        </button>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  );
}
