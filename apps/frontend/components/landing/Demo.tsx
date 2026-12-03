"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

/**
 * One run through the editor, as a screen recording.
 *
 * This replaced `TheLoop` -- four cells that described the loop in words and
 * line art. The recording is the same four steps actually happening, so the
 * section below it (`Features`) now reads as four close-ups of something the
 * reader has already watched rather than four more assertions.
 *
 * **Nothing is fetched until the section is close to the viewport.** The
 * <video> ships with no `src` at all: `preload="none"` alone still lets some
 * browsers reach for metadata, and this file is megabytes, not kilobytes. The
 * sources are mounted by the observer below, which means a reader who bounces
 * off the hero pays for the poster and nothing else. The poster is a real
 * frame, so the box looks finished before anything loads.
 *
 * **It pauses when it scrolls away.** A looping 62s decode in a background
 * tab or three screens up is pure heat. The same observer that mounts the
 * sources parks the video when it leaves.
 *
 * **Autoplay is a request, not a guarantee, and never overrides the reader.**
 * Four things can stop it and all four are handled rather than hidden:
 * `prefers-reduced-motion: reduce` means it never starts on its own; a phone
 * does not start it either (see `wants()`); a browser may reject `play()`
 * (Low Power Mode, a per-site setting) and the rejection restores the play
 * button instead of leaving a dead frame; and once the reader presses pause,
 * `heldRef` keeps the observer from starting it again behind their back.
 * WCAG 2.2.2 wants a control on anything that moves by itself for more than
 * five seconds -- that is what the button is, not decoration.
 *
 * The recording has **no audio track**, so there is no mute control and
 * nothing to caption. What it shows is written out in `demo.description` and
 * carried on the <video> for anyone who cannot watch it.
 */
/**
 * Whether the recording may start on its own.
 *
 * Reduced motion is the obvious half. The width test is the one worth
 * explaining: this is a recording of a *desktop* browser, and under the
 * page's own 768px breakpoint it renders about 348px wide, where the UI
 * inside it is far too small to read. Starting it there would spend three
 * megabytes of somebody's mobile data on a picture nobody can make out. The
 * poster and the caption carry the section on a phone, and the play button
 * is still there for anyone who wants it anyway.
 */
function wants(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return window.matchMedia("(min-width: 768px)").matches;
}

export default function Demo() {
  const t = useTranslations("landing.demo");
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  // The reader pressed pause. Sticky for the life of the page: the observer
  // checks it before every resume, so scrolling past does not undo the choice.
  const heldRef = useRef(false);
  const [armed, setArmed] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setArmed(true);
          if (!wants() || heldRef.current) return;
          // The <source> children land on the same commit that flips `armed`,
          // so on the first pass the element has nothing to play yet. The
          // effect below picks it up once they are mounted.
          void videoRef.current?.play().catch(() => setPlaying(false));
        } else {
          videoRef.current?.pause();
        }
      },
      // Start fetching a little before the section arrives, so the first
      // frame is decoded by the time it is actually on screen.
      { rootMargin: "200px 0px", threshold: 0.01 },
    );
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  // First play, once the sources exist. Separate from the observer because
  // `armed` is what mounts them, and that has to render before play() works.
  useEffect(() => {
    if (!armed || heldRef.current || !wants()) return;
    void videoRef.current?.play().catch(() => setPlaying(false));
  }, [armed]);

  function toggle() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      heldRef.current = false;
      setArmed(true);
      void video.play().catch(() => setPlaying(false));
    } else {
      heldRef.current = true;
      video.pause();
    }
  }

  return (
    <section className="landing-section mx-auto max-w-[72rem] px-5">
      {/* No heading. The recording is the one thing on this page that explains
          itself while you watch it, and a title above it was restating the
          first two seconds. Nothing in here is an <h3>, so dropping the <h2>
          leaves no hole in the outline, and what the recording shows is still
          written out for anyone who cannot watch it -- in the figcaption, and
          on the <video> itself through `demo.description`. */}
      <figure className="landing-demo" ref={frameRef}>
        <div className="landing-demo-frame">
          <video
            ref={videoRef}
            className="landing-demo-video"
            poster="/video/demo-poster.webp"
            width={1280}
            height={720}
            muted
            loop
            playsInline
            preload="none"
            aria-label={t("description")}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          >
            {armed ? <source src="/video/demo.mp4" type="video/mp4" /> : null}
          </video>
          <button
            type="button"
            className="landing-demo-toggle"
            data-playing={playing ? "true" : "false"}
            onClick={toggle}
            aria-label={playing ? t("pause") : t("play")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              {playing ? (
                <path d="M9 5h2.5v14H9zm5.5 0H17v14h-2.5z" />
              ) : (
                <path d="M8 5.5v13l11-6.5z" />
              )}
            </svg>
          </button>
        </div>
        <figcaption className="landing-demo-caption">{t("caption")}</figcaption>
      </figure>
    </section>
  );
}
