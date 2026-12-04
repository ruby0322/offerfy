import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import EditorMock from "@/components/landing/EditorMock";
import { markFor } from "@/components/employer-marks";

// Reused rather than re-pasted: the wall already carries this path, and two
// copies of a 2kB `d` string drift the moment one of them is corrected.
const OPENAI_MARK = markFor("OpenAI");

/**
 * The hero: a claim, the editor running, and the ask -- in that order in the
 * DOM, which is the order a phone reads them in.
 *
 * The three children used to be two: all the copy in one column and the mock
 * after it. On a desktop that is two columns side by side and it reads fine,
 * but a phone got the same stack flattened, and the stack put every word of
 * the claim and all four controls ahead of the one thing on the page that
 * shows the product working. The result was a first screen of nothing but
 * type, with the editor starting 464px down an 844px screen and running off
 * the bottom -- the proof arrived after the reader had already been asked to
 * decide.
 *
 * So the ask moves below the mock on a phone, and because that is also the
 * DOM order there is no `order` here for the layout to disagree with: a
 * keyboard still reaches Upload and Browse in the order they are written.
 *
 * From 900px up the mock is not a column beside the copy any more. It is a
 * full-size resume on a layer behind it, cropped by the right edge of the
 * screen, with the conversation floating over the part of it that is visible;
 * the copy is vertically centred on the left over a wash of the page's own
 * paper. That is a layout, so it is in `.landing-hero` and not here, but it
 * is why this is still three children: the mock has to be a sibling of the
 * copy to be a layer behind it, and the ask has to be its own child to sit
 * under the head in a grid that the mock is not in.
 */
export default function Hero() {
  const t = useTranslations("landing.hero");
  return (
    // `pt-10` on a phone, not `pt-16`. 64px of empty paper under a 57px header
    // is a third of a 844px screen spent before the first word, and unlike the
    // desktop layout there is no second column for it to balance.
    <section className="landing-hero mx-auto max-w-[72rem] px-5 pb-16 pt-10 md:pb-20 md:pt-24">
      <div className="landing-hero-head">
        {/* The badge is beside the kicker, not under the actions where it
            used to be. It moved down originally because at the top it
            competed with the headline for the first look; what changed is the
            bottom of the hero, which is now the buttons against a full-size
            document, and a credential alone below them read as small print
            rather than as proof. Up here it is read with the kicker, as the
            line of context before the claim. It still links to the
            announcement -- a credential a reader cannot check is just a
            sticker -- and `.landing-badge` is untouched: only its position in
            this tree changed, so the glass pill is the same pill. */}
        <div className="landing-eyebrow">
          <p className="landing-kicker">
            <span className="landing-kicker-mark" aria-hidden="true" />
            {t("kicker")}
          </p>
          <Link href="/blog/openai-for-startups" className="landing-badge" title={t("badgeTitle")}>
            {OPENAI_MARK ? (
              <svg className="landing-badge-mark" viewBox="0 0 24 24" aria-hidden="true">
                <path d={OPENAI_MARK.d} />
              </svg>
            ) : null}
            {t("badge")}
          </Link>
        </div>
        {/* The size is in globals.css (`.landing-hero-title`), because on a
            phone it is not one number: see that rule. No `text-[…]` utility
            here -- an unlayered rule in that file would beat it anyway.

            The margin is there too, and so is the sub's: the three gaps down
            this column have to open up together at 900px, where the headline
            nearly doubles, and a `mt-4` left here would quietly lose to the
            rule that does it. */}
        <h1 className="landing-hero-title font-display max-w-[22ch] leading-[1.18] tracking-tight text-ink">
          {t("headline")}
        </h1>
        {/* The measure is in globals.css, not a `max-w-` utility: it differs by
            script, and the sub is three clauses that should break between them
            rather than inside one. See `.landing-hero-sub`. */}
        <p className="landing-hero-sub text-base text-muted-foreground md:text-lg">
          {t("sub")}
        </p>
      </div>

      <EditorMock />

      <div className="landing-hero-ask">
        {/* No layout utilities here on purpose: a phone stacks these and a
            desktop wraps them in a row, and the two shapes live in
            `.landing-hero-actions`. An unlayered rule in globals.css beats a
            Tailwind utility, so the layout cannot be split between the two
            places without one of them silently losing. */}
        <div className="landing-hero-actions">
          <Link href="/upload" className="landing-cta">
            {t("ctaUpload")}
          </Link>
          {/* Two, not three. 「或從頭建立」 was here as a third, smaller
              line, and in a composition whose left column is the only thing
              on paper it was a third thing to read in the one place the eye
              has to land. `/create` is still reachable: the upload page
              offers it to anyone who opens it without a file. */}
          <Link href="/jobs" className="landing-cta-ghost">
            {t("ctaJobs")}
          </Link>
        </div>
      </div>
    </section>
  );
}
