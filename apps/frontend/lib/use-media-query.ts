"use client";

import { useMemo, useSyncExternalStore } from "react";

// The width below which the editor stops being two columns. Panes narrower than
// this cannot hold a page of Typst and a page of preview at once.
export const NARROW_SCREEN = "(max-width: 899px)";

/**
 * Tracks a media query. Returns false on the server and for the first paint, so
 * a component that branches on it should not be the first thing a reader sees.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useMemo(
    () => (onStoreChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onStoreChange);
      return () => media.removeEventListener("change", onStoreChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * How far down the layout viewport the reader can actually see, in CSS px:
 * `offsetTop + height` of the visual viewport.
 *
 * `height` alone is not that number, and the difference is the whole bug this
 * exists to avoid. When iOS Safari opens the keyboard it does not shrink the
 * layout viewport -- it shrinks the VISUAL viewport and scrolls it down the
 * layout one so the focused field clears the keys, which is what `offsetTop`
 * reports. A shell sized to `height` alone still starts at the top of the
 * document, so it ends `offsetTop` px above the bottom of what the reader can
 * see, and those pixels are page background: the "blank block under the chat
 * input" reported on 2026-12-04. Sizing it to the bottom edge instead leaves
 * the shell covering everything visible, with the composer on the keyboard.
 *
 * Sizing rather than translating on purpose. `transform` on the shell would
 * make it the containing block for every `position: fixed` descendant, and
 * the editor has four (FormatPopover, PreviewSelectionPopover,
 * CreateTailorDialog, and the collapsed chat overlay), none of them portalled.
 */
export function visualViewportBottom(viewport: {
  height: number;
  offsetTop: number;
}): number {
  // Rounded so a sub-pixel scroll offset does not re-render on every frame.
  return Math.round(viewport.offsetTop + viewport.height);
}

/**
 * `visualViewportBottom` as a subscription. Returns null where there is
 * nothing to correct for (no visualViewport, or a layout that does not need
 * it), so callers can fall back to dvh.
 */
export function useVisualViewportBottom(enabled: boolean): number | null {
  const subscribe = useMemo(
    () => (onStoreChange: () => void) => {
      const viewport = enabled ? window.visualViewport : null;
      if (!viewport) return () => {};
      viewport.addEventListener("resize", onStoreChange);
      viewport.addEventListener("scroll", onStoreChange);
      return () => {
        viewport.removeEventListener("resize", onStoreChange);
        viewport.removeEventListener("scroll", onStoreChange);
      };
    },
    [enabled],
  );
  return useSyncExternalStore(
    subscribe,
    () => {
      if (!enabled) return null;
      const viewport = window.visualViewport;
      if (!viewport) return null;
      return visualViewportBottom(viewport);
    },
    () => null,
  );
}
