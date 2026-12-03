import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PRIVACY_ICONS } from "./privacy-icons";

/**
 * Six things that are true about a person's resume here, between the feature
 * rows and the questions.
 *
 * **Why it sits where it does.** The brief was explicit that privacy matters
 * less than communicating what the product does, so this cannot come before
 * `Features`. It also cannot come after `Faq`, because two of the questions
 * there ("will it invent experience", "will you apply for me") are privacy
 * answers and would be read before their own section. Between the two is the
 * only honest spot.
 *
 * **Every line is checkable against `legal.privacy`, and that is the point.**
 * In order: the talent-referral section's "此功能預設關閉"; "絕不包含你的電子
 * 郵件、電話或連結"; "我們都會記錄是誰讀取"; "只會顯示給你，雇主永遠不會收到";
 * the Terms' "我們不會代你投遞"; and "我們不出售個人資料". Change one of those
 * policies and this file is wrong -- the same bargain `Faq.tsx` makes.
 *
 * **Two of them were wrong on the first pass, and both are easy to get wrong
 * again.**
 *
 * The first promise said 「你沒自己打開，履歷不會出去」. The resume does go out:
 * `legal.privacy` is explicit that saving job preferences is a standing
 * request to read it for matching, several times a day, independent of the
 * employer-referral consent -- `app/jobs/build_digests.py` and `score_sweep`
 * both call `build_facts`, which sends it to a model provider. What
 * "開放媒合" actually gates is employers, so the line says 「雇主看不到」.
 *
 * The third names two different screens on purpose. The count is in settings
 * (`settings.profileDisclosures`, under 「雇主會看到的人才檔案」); the readers
 * themselves are at `/dashboard/profile` (「你的個人資料」), the only place
 * `recipient_label` renders. An earlier draft pointed both halves at the
 * talent profile, where the names are not.
 *
 * **What does not go here.** An earlier draft followed the six with a block of
 * the product's own shortcomings -- resumes going to a model provider, account
 * deletion still being an email -- on the theory that admitting flaws earns
 * trust. That was the author's theory, not the owner's, and it was cut:
 * 「完全是自砸招牌」. The landing page is the one place the product says what
 * it does; those facts live in the privacy policy, in full, which the link at
 * the end goes to. The GA line stays because it is a disclosure that ends in a
 * reassurance, not a confession.
 *
 * No state, no fetch, no numbers -- so unlike `CompanyWall` and `Features`
 * there is nothing here that can drift away from the live catalogue.
 */
export default async function Privacy() {
  const t = await getTranslations("landing.privacy");
  const promises = t.raw("promises") as { lead: string; rest: string }[];
  return (
    <section className="landing-section mx-auto max-w-[72rem] px-5">
      <div className="landing-privacy">
        <p className="landing-kicker">
          <span className="landing-kicker-mark" aria-hidden="true" />
          {t("kicker")}
        </p>
        {/* Borrows `.landing-section-title` whole so this heading cannot drift
            away from the other sections' at either breakpoint; the extra class
            only pulls it up under the kicker. */}
        <h2 className="landing-section-title landing-privacy-title font-display">{t("title")}</h2>
        <ul className="landing-privacy-list">
          {promises.map((promise, index) => (
            <li key={promise.lead}>
              {/* The icon sits inside the lead rather than in a column of its
                  own, so the second line starts at the icon's left edge and
                  the row has one left edge instead of two.

                  Decorative: the promise says the thing, the icon only makes
                  the row scannable. Announcing it would read the list twice.
                  See `privacy-icons.ts` for why the order is load-bearing. */}
              <b>
                <svg
                  className="landing-privacy-icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  {PRIVACY_ICONS[index]?.paths.map((d) => (
                    <path key={d} d={d} />
                  ))}
                </svg>
                {promise.lead}
              </b>
              <span>{promise.rest}</span>
            </li>
          ))}
        </ul>
        {/* The link gets its own line rather than trailing the sentence: on
            one line it landed at the measure's edge and broke mid-label
            (「完 / 整的隱私權政策」), and a link cut in half reads as a
            rendering fault. */}
        <div className="landing-privacy-foot">
          <p>{t("analytics")}</p>
          <p>
            <Link href="/privacy" className="landing-cta-link">
              {t("policyLink")}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
