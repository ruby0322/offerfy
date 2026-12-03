import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import EditorMock from "@/components/landing/EditorMock";
import { markFor } from "@/components/employer-marks";

// Reused rather than re-pasted: the wall already carries this path, and two
// copies of a 2kB `d` string drift the moment one of them is corrected.
const OPENAI_MARK = markFor("OpenAI");

export default function Hero() {
  const t = useTranslations("landing.hero");
  return (
    <section className="landing-hero mx-auto max-w-[72rem] px-5 pb-16 pt-16 md:pb-20 md:pt-24">
      <div className="landing-hero-copy">
        <div className="landing-eyebrow">
          <p className="landing-kicker">
            <span className="landing-kicker-mark" aria-hidden="true" />
            {t("kicker")}
          </p>
        </div>
        <h1 className="font-display mt-4 max-w-[22ch] text-[1.9rem] leading-[1.18] tracking-tight text-ink md:text-[2.65rem]">
          {t("headline")}
        </h1>
        {/* The measure is in globals.css, not a `max-w-` utility: it differs by
            script, and the sub is three clauses that should break between them
            rather than inside one. See `.landing-hero-sub`. */}
        <p className="landing-hero-sub mt-4 text-base leading-relaxed text-muted-foreground md:text-lg">
          {t("sub")}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Link href="/upload" className="landing-cta">
            {t("ctaUpload")}
          </Link>
          <Link href="/jobs" className="landing-cta-ghost">
            {t("ctaJobs")}
          </Link>
          <Link href="/create" className="landing-cta-link">
            {t("ctaCreate")}
          </Link>
        </div>
        {/* The badge sits under the actions rather than beside the kicker. At
            the top it competed with the headline for the first look; a
            credential is worth more where the reader has already decided to
            care. It still links to the announcement -- a credential a reader
            cannot check is just a sticker -- and `.landing-badge` is untouched:
            only its position in this tree changed, so the glass pill is the
            same pill. */}
        <div className="mt-6">
          <Link href="/blog/openai-for-startups" className="landing-badge" title={t("badgeTitle")}>
            {OPENAI_MARK ? (
              <svg className="landing-badge-mark" viewBox="0 0 24 24" aria-hidden="true">
                <path d={OPENAI_MARK.d} />
              </svg>
            ) : null}
            {t("badge")}
          </Link>
        </div>
      </div>
      <EditorMock />
    </section>
  );
}
