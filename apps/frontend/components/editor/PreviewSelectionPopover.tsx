"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { TextQuote } from "lucide-react";
import { normalizeReferenceText } from "@/lib/chat-reference";
import { placePopover, type Placement, type Rect } from "@/lib/popover-placement";

/**
 * The one button that floats over a selection in the compiled preview: take these words
 * into the chat as a reference.
 *
 * The preview is selectable because `PreviewTextLayer` lays a transparent copy of the
 * page's text over the picture. That made the page quotable by hand; this makes it
 * quotable in one click, so "fix this line" can point at the line instead of describing
 * it. Placement is `placePopover`, the same pure function the format bar in the fields
 * tab uses, so it is kept inside the preview's own scroll box and never floats over the
 * toolbar above it or the ATS strip below.
 */

type Props = {
  /** The preview's scroll container. Null before mount, and while there is no preview. */
  scroller: HTMLElement | null;
  /** The button's label and its accessible name. */
  label: string;
  /** The selection, collapsed to one line, and the 1-based page it started on. */
  onAdd: (text: string, page: number) => void;
};

type Found = {
  text: string;
  page: number;
  anchor: Rect;
};

const LAYER = ".preview-text-layer";
const PAGE = "[data-preview-page]";

function elementOf(node: Node | null): Element | null {
  if (!node) return null;
  return node.nodeType === 1 ? (node as Element) : node.parentElement;
}

/** The 1-based page a node sits on, or null when it is not on one. */
function pageOf(node: Node | null): number | null {
  const page = elementOf(node)?.closest(PAGE);
  const index = Number(page?.getAttribute("data-preview-page"));
  return Number.isInteger(index) && index >= 0 ? index + 1 : null;
}

function read(scroller: HTMLElement): Found | null {
  const sel = document.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  // Both ends have to be in a text layer of *this* preview. A selection that started on
  // the page and ran out into the panel beside it is not a reference to anything, and
  // `sel.toString()` would carry the surrounding chrome's text into the quote.
  const start = elementOf(range.startContainer)?.closest(LAYER);
  const end = elementOf(range.endContainer)?.closest(LAYER);
  if (!start || !end || !scroller.contains(start) || !scroller.contains(end)) return null;
  const text = normalizeReferenceText(sel.toString());
  if (!text) return null;
  const page = pageOf(range.startContainer);
  if (page === null) return null;
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return {
    text,
    page,
    anchor: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
  };
}

export default function PreviewSelectionPopover({ scroller, label, onAdd }: Props) {
  const popRef = useRef<HTMLDivElement | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [pos, setPos] = useState<Placement | null>(null);
  // A drag is a selection being made, not one that has been made: following it would put
  // a button under the cursor that is still moving. Nothing is offered until the pointer
  // comes up. A keyboard selection never sets this, so shift+arrow still gets the button.
  const draggingRef = useRef(false);

  // `selectionchange` is a document event; there is no per-element one.
  useEffect(() => {
    if (!scroller) return;
    const onSelection = () => {
      if (draggingRef.current) {
        // The drag will be over before this matters, and leaving a stale popover up
        // while the selection grows under it is worse than none.
        setFound(null);
        return;
      }
      setFound(read(scroller));
    };
    const onPointerDown = (event: PointerEvent) => {
      // A click on the popover itself must not count as starting a new selection: the
      // button cancels its own mousedown, so no drag is coming.
      if (event.target instanceof Node && popRef.current?.contains(event.target)) return;
      draggingRef.current = true;
      setFound(null);
    };
    const onPointerUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      // The browser settles the selection after the pointer event, so read it next tick.
      window.setTimeout(() => setFound(read(scroller)), 0);
    };
    document.addEventListener("selectionchange", onSelection);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("pointercancel", onPointerUp, true);
    return () => {
      document.removeEventListener("selectionchange", onSelection);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("pointercancel", onPointerUp, true);
      draggingRef.current = false;
      setFound(null);
    };
  }, [scroller]);

  const reposition = useCallback(() => {
    const el = popRef.current;
    if (!el || !scroller) return;
    // Re-read rather than reuse the anchor the last render was placed against: these are
    // viewport coordinates, and this runs because the page scrolled under them. A read
    // that comes back empty leaves the popover where it was -- the `selectionchange` that
    // is about to fire is what takes it down.
    const now = read(scroller);
    if (!now) return;
    setPos(
      placePopover({
        anchor: now.anchor,
        container: scroller.getBoundingClientRect(),
        viewport: { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight },
        size: { width: el.offsetWidth, height: el.offsetHeight },
        // A phone draws its own copy/share menu above the selection, so go below it.
        prefer: window.matchMedia("(pointer: coarse)").matches ? "below" : "above",
      }),
    );
  }, [scroller]);

  // Measured before the browser paints: the width is the label's, which is not known
  // until it is rendered, and the first frame is hidden.
  useLayoutEffect(() => {
    if (found) reposition();
  }, [found, reposition]);

  useEffect(() => {
    if (!found) return;
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [found, reposition]);

  if (!scroller || !found) return null;

  const shown = pos !== null && !pos.hidden;

  return (
    <div
      ref={popRef}
      className="preview-select-popover"
      style={{
        position: "fixed",
        left: pos && !pos.hidden ? pos.left : 0,
        top: pos && !pos.hidden ? pos.top : 0,
        visibility: shown ? "visible" : "hidden",
        pointerEvents: shown ? "auto" : "none",
      }}
      // Mousedown inside a non-editable element collapses the selection, and the click
      // would then land on nothing. The click itself still fires.
      onMouseDown={(event) => event.preventDefault()}
    >
      <button
        type="button"
        title={label}
        aria-label={label}
        data-testid="preview-add-reference"
        onClick={() => {
          // What the surface holds now, not what the last render drew: the read is free,
          // and the selection may have gone since.
          const now = scroller ? read(scroller) : null;
          if (!now) {
            setFound(null);
            return;
          }
          onAdd(now.text, now.page);
          // The chip is the receipt. Dropping the selection dismisses the button rather
          // than leaving it hanging over words that have already been quoted.
          document.getSelection()?.removeAllRanges();
          setFound(null);
        }}
      >
        <TextQuote className="size-[1rem] shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>
    </div>
  );
}
