"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import ZoomToolbar from "@/components/editor/ZoomToolbar";
import PreviewTextLayer from "@/components/editor/PreviewTextLayer";
import PreviewSelectionPopover from "@/components/editor/PreviewSelectionPopover";
import PreviewHighlight from "@/components/editor/PreviewHighlight";
import AtsStrip from "@/components/editor/AtsStrip";
import { Button } from "@/components/ui/button";
import type { AtsCheckName } from "@/lib/ats-checks";
import type { AtsReport, PreviewBand, PreviewTextLayer as TextLayer } from "@/lib/api";
import {
  bandNeedsScrollIntoView,
  bandsOnPage,
  canCenter,
  scrollTopToCenter,
  type ScrollMeasure,
} from "@/lib/preview-highlight";

/**
 * How the first band of `kind` sits in `container`, or null when there is none.
 *
 * The bands are in DOM order -- page by page, top to bottom -- so the first one found is
 * the first line of a wrapped field. The browser has already resolved their `cqw`
 * lengths, so the geometry is read off the elements rather than recomputed.
 */
function firstBandMeasure(
  container: HTMLElement,
  kind: "edit" | "delete" | "quote",
): ScrollMeasure | null {
  const band = container.querySelector(
    `.preview-highlight[data-kind="${kind}"] .preview-highlight-band`,
  );
  if (!band) return null;
  const rect = band.getBoundingClientRect();
  return {
    bandTop: rect.top,
    bandHeight: rect.height,
    containerTop: container.getBoundingClientRect().top,
    scrollTop: container.scrollTop,
    clientHeight: container.clientHeight,
    scrollHeight: container.scrollHeight,
  };
}

/**
 * Only the container is moved: `scrollIntoView` would walk every scrollable ancestor,
 * including the document, and in the side-by-side layout that drags the field out from
 * under the cursor that just clicked it.
 */
function scrollContainerTo(container: HTMLElement, top: number): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  container.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
}

/**
 * Scroll `container` so the first band of `kind` is in the middle of it. Returns whether
 * it scrolled; false means there was no band to go to, or the container was not laid out,
 * and nothing moved.
 */
function centreFirstBand(container: HTMLElement, kind: "edit" | "delete"): boolean {
  const measure = firstBandMeasure(container, kind);
  if (!measure || !canCenter(measure)) return false;
  scrollContainerTo(container, scrollTopToCenter(measure));
  return true;
}

/**
 * How much of the scroller's foot is covered by chrome drawn over it.
 *
 * In the collapsed editor the floating composer sits across the bottom of this pane, so
 * the last inch or so of the paper is on screen but behind something. Measured off the
 * composer itself rather than assumed: it grows with a note above it and with a second
 * line of draft, and a constant here would be wrong the moment either happened. Zero in
 * the side-by-side layout, where nothing is over the page.
 */
function floatingInset(container: HTMLElement): number {
  const chrome = container.parentElement?.querySelector(".editor-collapsed-composer");
  if (!chrome) return 0;
  const rect = chrome.getBoundingClientRect();
  if (rect.height <= 0) return 0;
  return Math.max(0, container.getBoundingClientRect().bottom - rect.top);
}

/**
 * Bring the hovered card's line into view, and only if it is not already there.
 *
 * Hovering a card is not a request to move the page -- the pointer is in the margin and
 * the paper under it should hold still -- so unlike a focused field this does nothing
 * when the lit line is already readable. `bandNeedsScrollIntoView` is that decision and
 * it is pure; what is left here is the measuring.
 */
function bringQuoteIntoView(container: HTMLElement): void {
  const measure = firstBandMeasure(container, "quote");
  if (!measure) return;
  if (!bandNeedsScrollIntoView(measure, floatingInset(container))) return;
  scrollContainerTo(container, scrollTopToCenter(measure));
}

/**
 * How long the pointer has to rest on a card before the page moves for it.
 *
 * Sweeping down a column of nine cards crosses every one of them, and scrolling for each
 * in turn would make the paper lurch for cards the reader never stopped at. Short enough
 * that stopping on a card feels like the cause, long enough that passing over one is not.
 */
const HOVER_SCROLL_DELAY_MS = 180;

type Props = {
  previewUrls: string[];
  /** Parallel to `previewUrls` where it is known; short or empty otherwise. */
  textLayers?: TextLayer[];
  /** The lines of the focused field, across every page; drawn in the accent. */
  editBands?: PreviewBand[];
  /** The lines an armed delete would take, across every page; drawn as danger. */
  deleteBands?: PreviewBand[];
  /** The lines the hovered tailor card points at; drawn in the accent while hovered. */
  quoteBands?: PreviewBand[];
  /** The lines a rewrite just wrote; drawn in success, and faded out by the CSS. */
  justBands?: PreviewBand[];
  /**
   * The tailor pass, as a column beside the page rather than inside the thread.
   *
   * It is a **sibling of the page's scroller**, not a row inside it, and that is
   * what lets the two scroll apart: a long review and a long resume each get their
   * own scrollbar, and reading to the bottom of the cards does not carry the paper
   * off the top of the window. The resume still moves, for the same reason as
   * before -- the column takes width from the scroller, so the page centred inside
   * it slides right by half of that, with no absolute positioning anywhere.
   */
  margin?: ReactNode;
  /**
   * What the bands are of: the focused field, and the armed delete. Arriving at a new
   * non-null key scrolls its first band to the middle once; the bands refetching under
   * the same key (every commit does) must not move the page back under the reader, and
   * null (blurred, disarmed) does nothing.
   */
  editKey?: string | null;
  deleteKey?: string | null;
  /**
   * The suggestion card the pointer is on, or null. Its line is scrolled to only when it
   * is out of sight; see `bringQuoteIntoView`. Keyed on the card rather than on the bands
   * so resting on one card scrolls once, and so leaving the margin moves nothing.
   */
  quoteKey?: string | null;
  previewAlt: string;
  previewError: string;
  /**
   * Takes a selection in the preview into the chat as a reference: the words, collapsed
   * to one line, and the 1-based page they started on. Absent leaves the preview
   * selectable but with no button over it -- which is what the share view wants.
   */
  onAddReference?: (text: string, page: number) => void;
  addReferenceLabel?: string;
  report: AtsReport | null;
  downloadLabel: string;
  downloading: boolean;
  onDownload: () => void;
  onFixAts?: (name: AtsCheckName) => void;
  fixingAts?: boolean;
  overlay?: ReactNode;
  /**
   * Chrome laid over the preview while something else owns the window -- today the
   * collapsed editor's floating composer and its one message. Drawn under `overlay`:
   * a compile error has to stay the frontmost thing on the page.
   */
  floating?: ReactNode;
  showAts?: boolean;
};

export default function EditorPreview({
  previewUrls,
  textLayers,
  editBands,
  deleteBands,
  quoteBands,
  justBands,
  margin,
  editKey,
  deleteKey,
  quoteKey,
  previewAlt,
  previewError,
  onAddReference,
  addReferenceLabel,
  report,
  downloadLabel,
  downloading,
  onDownload,
  onFixAts,
  fixingAts,
  overlay,
  floating,
  showAts = true,
}: Props) {
  const [scale, setScale] = useState(1);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  // The same element as `scrollerRef`, held in state as well: the selection popover is a
  // child that needs it on the render it mounts in, and a ref is null then. The setter is
  // stable on purpose -- an inline ref callback is a new function every render, so React
  // would detach it (null) and reattach it each time, and this state would flap with it.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const holdScroller = useCallback((el: HTMLDivElement | null) => {
    scrollerRef.current = el;
    setScroller(el);
  }, []);
  /** The key each kind last scrolled to, so one arrival scrolls once. */
  const centred = useRef<{ edit: string | null; delete: string | null }>({
    edit: null,
    delete: null,
  });

  useEffect(() => {
    const container = scrollerRef.current;
    const wants = [
      ["edit", editKey ?? null],
      ["delete", deleteKey ?? null],
    ] as const;
    for (const [kind, key] of wants) {
      if (key === null) {
        centred.current[kind] = null;
        continue;
      }
      if (centred.current[kind] === key || !container) continue;
      // No band yet (the fetch is still out, or this unit has none) leaves the key
      // unmarked, so the bands arriving later still get their one scroll.
      if (centreFirstBand(container, kind)) centred.current[kind] = key;
    }
  }, [editKey, deleteKey, editBands, deleteBands, textLayers, previewUrls]);

  useEffect(() => {
    const container = scrollerRef.current;
    if (!container || !quoteKey) return;
    const timer = window.setTimeout(() => bringQuoteIntoView(container), HOVER_SCROLL_DELAY_MS);
    // Leaving the card, or crossing to the next one, cancels the scroll this one asked
    // for -- which is what makes a sweep down the column cost nothing.
    return () => window.clearTimeout(timer);
  }, [quoteKey, quoteBands]);

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-background">
      {/* Pinned to the pane rather than stuck to the top of the scroller, which is
          where it used to live. Same place on screen, but the scroller is no longer
          the full width of the pane, and a toolbar inside it would now ride in from
          the page's right edge instead of the window's. */}
      <div className="pointer-events-none absolute top-0 right-0 z-30 flex">
        <div className="m-3 flex items-center gap-2 pointer-events-auto">
          <Button
            type="button"
            size="sm"
            className="bg-primary text-primary-foreground hover:opacity-90"
            onClick={onDownload}
            disabled={downloading}
          >
            {downloadLabel}
          </Button>
          <ZoomToolbar value={scale} onChange={setScale} />
        </div>
      </div>
      {/* The cards and the paper are centred **as a pair**, which is what puts the
          column against the page instead of out at the window's edge. The scroller
          is capped at the page's own width (52rem plus its 2rem of padding) rather
          than filling the pane, so there is no centring gap between the two for the
          column to sit on the far side of. With the column held off to the left the
          pair is just the scroller, so the page centres exactly where it always
          did, and bringing the column in slides it right by half of 21rem. */}
      <div className="relative flex min-h-0 flex-1 justify-center">
        {margin}
        <div
          ref={holdScroller}
          className="h-full min-h-0 w-full max-w-[54rem] min-w-0 overflow-auto"
        >
          {/* Room to scroll past both edges of the paper.
              It used to be `pt-2 pb-4`, which meant neither edge could be looked at
              clean: the download button and the zoom toolbar sit over the top-right
              corner of page one, and in the collapsed view the floating composer
              covers the foot of the last page -- at either end of the scroll the
              thing you wanted to see was the thing behind the chrome. Now each end
              scrolls clear of it, and 14/48 rather than one number for both because
              the two pieces of chrome are not the same height. The bottom matches
              the room `TailorMargin` leaves itself for the same composer, plus a
              little, so the cards and the paper run out at about the same place. */}
          <div className="flex justify-center px-4 pt-14 pb-48">
            {previewUrls.length > 0 ? (
              <div
                className="w-full max-w-[52rem] origin-top"
                style={{ transform: `scale(${scale})` }}
              >
                <div className="flex flex-col gap-4">
                  {previewUrls.map((url, index) => (
                    // The page box is the text layer's container: its own width
                    // is what the overlay's cqw lengths resolve against, so it
                    // has to be exactly the image's width.
                    <div
                      // The page number, not the url. Every compile mints a fresh blob
                      // url for the same page, so keying on the url makes React unmount
                      // the whole column and mount a new one -- and for the instant the
                      // scroller is empty its `scrollHeight` is just the viewport, so
                      // the browser clamps `scrollTop` to 0. Putting the pages back does
                      // not put the scroll back, and the reader is thrown to page 1 by
                      // every recompile. Keyed by position, the `img` elements survive
                      // and only their `src` changes: each one goes on painting the
                      // previous page, at its height, until the new one has decoded.
                      key={index}
                      // Read back by the selection popover to name the page a quote came
                      // from. 0-based here; the reader is told the page, which is +1.
                      data-preview-page={index}
                      className="relative w-full overflow-hidden rounded-lg border border-rule bg-sheet"
                      style={{ containerType: "inline-size" }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={`${previewAlt} ${index + 1}`}
                        className="block h-auto w-full select-none"
                        draggable={false}
                      />
                      {/* Under the text layer, not over it: both ignore the pointer, but
                          the layer that makes the page selectable stays on top. Bands
                          are measured in the text layer's units, so a page without one
                          has nothing to draw them against. */}
                      {textLayers?.[index] ? (
                        <>
                          <PreviewHighlight
                            kind="edit"
                            bands={bandsOnPage(editBands ?? [], index)}
                            pageWidth={textLayers[index].width}
                          />
                          <PreviewHighlight
                            kind="delete"
                            bands={bandsOnPage(deleteBands ?? [], index)}
                            pageWidth={textLayers[index].width}
                          />
                          <PreviewHighlight
                            kind="quote"
                            bands={bandsOnPage(quoteBands ?? [], index)}
                            pageWidth={textLayers[index].width}
                          />
                          <PreviewHighlight
                            kind="just"
                            bands={bandsOnPage(justBands ?? [], index)}
                            pageWidth={textLayers[index].width}
                          />
                        </>
                      ) : null}
                      {textLayers?.[index] ? (
                        <PreviewTextLayer layer={textLayers[index]} />
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{previewError}</p>
            )}
          </div>
        </div>
        {onAddReference && addReferenceLabel ? (
          <PreviewSelectionPopover
            scroller={scroller}
            label={addReferenceLabel}
            onAdd={onAddReference}
          />
        ) : null}
        {floating}
        {overlay}
      </div>
      {showAts ? (
        <AtsStrip report={report} onFix={onFixAts} fixing={fixingAts} />
      ) : null}
    </div>
  );
}
