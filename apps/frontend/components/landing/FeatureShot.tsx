const SHOT_LOCALES = ["en", "zh-TW", "zh-CN"] as const;

type ShotLocale = (typeof SHOT_LOCALES)[number];

function shotLocale(locale: string): ShotLocale {
  return (SHOT_LOCALES as readonly string[]).includes(locale) ? (locale as ShotLocale) : "zh-TW";
}

/**
 * A real screenshot of the running app, in the reader's language and theme.
 *
 * **Two <img> rather than one <picture>.** Dark mode here is next-themes with
 * `attribute="class"`, so the page is dark because `<html>` carries `.dark`,
 * not because the OS asked for it. A `prefers-color-scheme` source inside
 * <picture> would therefore disagree with the page every time a reader uses
 * the theme toggle. Both files ship and globals.css shows one; the dark copy
 * is the same picture, so it is hidden from the accessibility tree instead of
 * repeating the caption.
 *
 * **One file per locale.** The text in a screenshot is baked in, and this
 * section's whole claim is that the picture is the product -- an English
 * reader looking at a Chinese dashboard would make it a stock photo.
 * Anything outside SHOT_LOCALES falls back to zh-TW rather than 404ing.
 *
 * **Every shot ships at 1x and 2x.** `width`/`height` are the 1x file's own
 * pixel size, which both reserves the box and is the size the picture renders
 * at; the `@2x` file is the same crop at twice the pixels, so a retina screen
 * gets one device pixel per image pixel instead of resampling a 1x file up.
 * These are screenshots of small UI type, which is exactly the content that
 * looks like a photocopy when it lands at 0.65 device pixels per CSS pixel.
 * Capture and crop live in the capture recipe, not here: if a shot is replaced
 * both files have to be replaced together, at exactly 1:2.
 */
export default function FeatureShot({
  slot,
  locale,
  alt,
  width,
  height,
}: {
  slot: string;
  locale: string;
  alt: string;
  width: number;
  height: number;
}) {
  const base = `/images/landing/feature-${slot}.${shotLocale(locale)}`;
  const common = { width, height, loading: "lazy", decoding: "async" } as const;
  return (
    <>
      <img
        {...common}
        className="landing-feature-shot landing-shot-light"
        src={`${base}.light.webp`}
        srcSet={`${base}.light.webp 1x, ${base}.light@2x.webp 2x`}
        alt={alt}
      />
      <img
        {...common}
        className="landing-feature-shot landing-shot-dark"
        src={`${base}.dark.webp`}
        srcSet={`${base}.dark.webp 1x, ${base}.dark@2x.webp 2x`}
        alt=""
        aria-hidden="true"
      />
    </>
  );
}
