import { MARK_FIELD, MARK_FRAME, MARK_INK } from "@/lib/pwa";

type MarkProps = {
  size: number;
  /** The white field, as a fraction of the canvas. */
  fieldRatio: number;
  /** The clay square, as a fraction of the canvas. */
  inkRatio: number;
};

/**
 * The Offerfy mark as flat rectangles, for next/og.
 *
 * Three nested squares and no text, which is the whole reason the icons can be
 * rendered at request time at all: satori needs a font the moment a glyph
 * appears, and there is none to load here.
 */
export function brandMark({ size, fieldRatio, inkRatio }: MarkProps) {
  const field = Math.round(size * fieldRatio);
  const ink = Math.round(size * inkRatio);
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: MARK_FRAME,
      }}
    >
      <div
        style={{
          width: field,
          height: field,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: MARK_FIELD,
        }}
      >
        <div style={{ width: ink, height: ink, background: MARK_INK }} />
      </div>
    </div>
  );
}

/** The favicon's proportions: a hairline frame around a nearly full field. */
export const MARK_ANY = { fieldRatio: 30 / 32, inkRatio: 10 / 32 } as const;

/**
 * The maskable proportions.
 *
 * Android crops a maskable icon to a shape of its own choosing, guaranteeing
 * only the centre circle of 80% diameter. A 512px icon therefore has 409px of
 * usable diameter, and a centred square only survives it up to a 409px
 * diagonal -- 289px a side. 284 is that, with a couple of pixels to spare,
 * and the field:ink ratio stays 3:1 so it is recognisably the same mark.
 */
export const MARK_MASKABLE = { fieldRatio: 284 / 512, inkRatio: 284 / 512 / 3 } as const;

/**
 * A week, on the icon routes.
 *
 * Not `immutable`: the paths under /icons carry no content hash, so a changed
 * mark would otherwise never reach anyone who had already installed. A week is
 * long enough that no page view ever pays for one of these.
 */
export const ICON_CACHE_CONTROL = "public, max-age=604800";
