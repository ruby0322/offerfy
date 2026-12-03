import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import EmployerLogo from "@/components/jobs/EmployerLogo";
import FilterBar from "@/components/jobs/FilterBar";
import JobResults from "@/components/jobs/JobResults";
import { FUNCTION_KEYS } from "@/components/jobs/facet-labels";
import { EMPLOYERS_HREF, employerRolesHref } from "@/lib/employers";
import {
  hasValue,
  jobPageQuery,
  sourceLabel,
  toggleValue,
  type JobEmployerProfile,
  type JobFacetOptions,
  type JobList,
  type JobQuery,
} from "@/lib/jobs";

type Props = {
  locale: AppLocale;
  profile: JobEmployerProfile;
  /** The employer's own filter, merged with whatever the visitor set. */
  query: JobQuery;
  visitorQuery: JobQuery;
  list: JobList;
  facets: JobFacetOptions | null;
};

/** Which accents are worth showing at all: one chip is not a distribution. */
const ACCENT_MIN = 2;
const ACCENT_MAX = 6;

/**
 * "Tracked since Jun 2026" -- when Offerfy first saw one of their postings.
 *
 * Month precision on purpose: the day we started polling a board is an
 * accident of when it was added, and a visitor reading an exact date would
 * reasonably take it for something about the employer.
 *
 * UTC-pinned like Timestamps' `absolute`, so the server pass and the
 * hydration pass agree. Unlike the ages in a job row this says nothing about
 * *now*, so it needs no client swap.
 */
function trackedSince(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/**
 * One employer: their counts, the shape of their hiring, and their postings.
 *
 * Structurally a curated board (JobBoardPage) with `company` as the locked
 * axis -- the filter bar, the facet counts and the list all come from the
 * same endpoints with the same query, so they cannot disagree. What the
 * boards do not have is the header: an employer is a thing a visitor has an
 * opinion about, and "142 open, 9 this week, hiring in 4 cities" is the part
 * of that opinion the catalog can actually answer.
 *
 * Everything on it is counted from their own postings. There is no company
 * record behind this page -- no blurb, no headcount, no logo beyond the
 * self-hosted mark -- and nothing here should imply one.
 */
export default async function EmployerPage({
  locale,
  profile,
  query,
  visitorQuery,
  list,
  facets,
}: Props) {
  const t = await getTranslations("jobs");
  const cities = profile.cities.slice(0, ACCENT_MAX);
  const functions = profile.functions.slice(0, ACCENT_MAX);
  const sources = profile.sources.map((source) => sourceLabel(source, locale)).join(" · ");

  // Both rows are multi-selects, like a curated board's: a chip toggles one
  // value and keeps every other filter the visitor had set. These counts are
  // the employer's own totals, so they do not move as chips go on -- the row
  // stays a control rather than becoming a readout of the current selection.
  const hrefWith = (change: Partial<JobQuery>) =>
    `${EMPLOYERS_HREF}/${profile.slug}${jobPageQuery({ ...visitorQuery, ...change })}`;
  const chosenCities = visitorQuery.city ?? [];
  const chosenFunctions = visitorQuery.function ?? [];

  return (
    <div className="jobs-index mx-auto max-w-[72rem] px-5">
      <p className="jobs-crumb">
        <Link href="/jobs">{t("title")}</Link>
        <span aria-hidden="true"> › </span>
        <Link href={EMPLOYERS_HREF}>{t("employersTitle")}</Link>
        <span aria-hidden="true"> › </span>
        <span>{profile.company}</span>
      </p>

      <div className="jobs-employer-head">
        <EmployerLogo company={profile.company} />
        <div>
          <h1 className="font-display">{profile.company}</h1>
          <p className="jobs-lead">{t("employerLead", { count: profile.open_count })}</p>
        </div>
      </div>

      <dl className="jobs-stats">
        <div className="jobs-stat">
          <dt>{t("employerStatOpen")}</dt>
          <dd>{profile.open_count.toLocaleString()}</dd>
        </div>
        <div className="jobs-stat">
          <dt>{t("employerStatNew")}</dt>
          <dd>{profile.new_count.toLocaleString()}</dd>
        </div>
        {/* Named "remote-flagged", not "remote": this is the employer's own
            flag on their board, which plenty of boards never set, so it
            undercounts rather than guessing from the description. Same
            caveat the /jobs/remote board carries. */}
        <div className="jobs-stat">
          <dt>{t("employerStatRemote")}</dt>
          <dd>{profile.remote_count.toLocaleString()}</dd>
        </div>
        {profile.first_seen_at ? (
          <div className="jobs-stat">
            <dt>{t("employerStatTracked")}</dt>
            <dd>{trackedSince(profile.first_seen_at, locale)}</dd>
          </div>
        ) : null}
      </dl>

      {cities.length >= ACCENT_MIN ? (
        <section className="jobs-accent">
          <h2 className="jobs-section-label">
            {t("employerWhere")}
            {chosenCities.length > 0 ? (
              <span className="jobs-section-note">
                {t("boardCitiesSelected", { count: chosenCities.length })}
              </span>
            ) : null}
          </h2>
          <div className="jobs-where-pills">
            {cities.map((option) => {
              const on = hasValue(chosenCities, option.value);
              return (
                <Link
                  key={option.value}
                  href={hrefWith({ city: toggleValue(chosenCities, option.value) })}
                  className={`jobs-pill${on ? " is-on" : ""}`}
                  aria-current={on ? "true" : undefined}
                >
                  {option.value}
                  <span className="jobs-opt-n">{option.count.toLocaleString()}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {functions.length >= ACCENT_MIN ? (
        <section className="jobs-accent">
          <h2 className="jobs-section-label">
            {t("employerWhat")}
            {chosenFunctions.length > 0 ? (
              <span className="jobs-section-note">
                {t("boardFunctionsSelected", { count: chosenFunctions.length })}
              </span>
            ) : null}
          </h2>
          <div className="jobs-where-pills">
            {functions.map((option) => {
              const on = hasValue(chosenFunctions, option.value);
              return (
                <Link
                  key={option.value}
                  href={hrefWith({ function: toggleValue(chosenFunctions, option.value) })}
                  className={`jobs-pill${on ? " is-on" : ""}`}
                  aria-current={on ? "true" : undefined}
                >
                  {t(FUNCTION_KEYS[option.value] ?? "functionOther")}
                  <span className="jobs-opt-n">{option.count.toLocaleString()}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <FilterBar
        query={query}
        facets={facets}
        locked={["company"]}
        boardLabel={profile.company}
      />

      {list.items.length === 0 ? (
        <p className="blog-empty">{t("emptyFiltered")}</p>
      ) : (
        <>
          <p className="jobs-count">{t("resultCount", { count: list.total })}</p>
          <JobResults locale={locale} query={query} initial={list} />
        </>
      )}

      <p className="jobs-employer-foot">
        {/* Named, not linked: Job stores the posting's URL, never the board's,
            so a board link here would have to be guessed from the source. */}
        {sources ? <span>{t("employerSources", { sources })}</span> : null}
        {/* The plain, complete, paged list. It is the only internal link into
            the long tail of this employer's postings -- everything above is
            either the first 20 or a query string robots.txt refuses -- and a
            person looking for "all of them, on one page" wants it too. */}
        {profile.open_count > 0 ? (
          <Link href={employerRolesHref(profile.slug, 1)}>
            {t("employerRolesAll", { count: profile.open_count })}
          </Link>
        ) : null}
        <Link href={EMPLOYERS_HREF}>{t("employersAll")}</Link>
      </p>
    </div>
  );
}
