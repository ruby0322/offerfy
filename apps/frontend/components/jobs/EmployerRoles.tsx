import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EMPLOYERS_HREF } from "@/lib/employers";
import type { JobListItem } from "@/lib/jobs";

type Props = {
  company: string;
  slug: string;
  page: number;
  pages: number;
  perPage: number;
  total: number;
  items: JobListItem[];
};

/** How many page numbers either side of the current one get their own link. */
const WINDOW = 3;

/**
 * Which page numbers to link, as numbers and `null` for an elision.
 *
 * First and last always, plus a window around the current page. A crawler
 * walks the chain through prev/next; first and last are what stop a deep page
 * from being twenty hops from anywhere.
 */
function pageWindow(page: number, pages: number): (number | null)[] {
  const wanted = new Set<number>([1, pages, page]);
  for (let at = 1; at <= WINDOW; at += 1) {
    if (page - at >= 1) wanted.add(page - at);
    if (page + at <= pages) wanted.add(page + at);
  }
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  let previous = 0;
  for (const n of sorted) {
    if (previous && n - previous > 1) out.push(null);
    out.push(n);
    previous = n;
  }
  return out;
}

/**
 * One page of an employer's postings, as plain links and nothing else.
 *
 * This exists for crawlers, and says so. The ~21k postings had no internal
 * links worth the name: the board and the employer page each server-render
 * their first 20 and put the rest behind a "load more" button, and every
 * filter link they do carry is a query string, which robots.txt refuses.
 * Sitemap-only URLs are the lowest-priority thing Google has, which is why a
 * measured 551 Googlebot requests a day never got anywhere near the
 * catalogue.
 *
 * So: ~300 of these hubs across 95 employers, each linking 100 postings on a
 * clean path, every posting reachable from exactly one of them. Deliberately
 * not the employer page with a bigger `limit` -- that page is a filterable
 * board for a person, and 100 interactive rows would make it heavier for
 * everyone to fix something only a crawler cares about.
 */
export default async function EmployerRoles({
  company,
  slug,
  page,
  pages,
  perPage,
  total,
  items,
}: Props) {
  const t = await getTranslations("jobs");
  const base = `${EMPLOYERS_HREF}/${slug}`;
  const href = (n: number) => `${base}/roles/${n}`;

  return (
    <div className="jobs-index mx-auto max-w-[72rem] px-5">
      <p className="jobs-crumb">
        <Link href="/jobs">{t("title")}</Link>
        <span aria-hidden="true"> › </span>
        <Link href={EMPLOYERS_HREF}>{t("employersTitle")}</Link>
        <span aria-hidden="true"> › </span>
        <Link href={base}>{company}</Link>
      </p>

      <h1 className="font-display">{t("employerRolesTitle", { company })}</h1>
      <p className="jobs-lead">{t("employerRolesLead", { count: total, perPage })}</p>
      <p className="jobs-count">{t("employerRolesPage", { page, pages })}</p>

      <ul className="my-8 grid gap-x-10 gap-y-1 sm:grid-cols-2">
        {items.map((job) => (
          <li key={job.id} className="py-1 text-[0.95rem] leading-snug">
            <Link href={`/jobs/${job.id}`} className="underline-offset-2 hover:underline">
              {job.title}
            </Link>
            {job.location ? (
              <span className="text-[0.85rem] opacity-60"> · {job.location}</span>
            ) : null}
          </li>
        ))}
      </ul>

      {pages > 1 ? (
        <nav className="flex flex-wrap items-center gap-x-3 gap-y-2 py-6 text-[0.9rem]">
          {page > 1 ? (
            <Link href={href(page - 1)} className="underline-offset-2 hover:underline">
              {t("pagePrev")}
            </Link>
          ) : null}
          {pageWindow(page, pages).map((n, at) =>
            n === null ? (
              // Keyed by position: the gap has no identity of its own.
              <span key={`gap-${at}`} aria-hidden="true" className="opacity-40">
                …
              </span>
            ) : n === page ? (
              <span key={n} aria-current="page" className="font-semibold">
                {n}
              </span>
            ) : (
              <Link key={n} href={href(n)} className="opacity-70 hover:underline">
                {n}
              </Link>
            ),
          )}
          {page < pages ? (
            <Link href={href(page + 1)} className="underline-offset-2 hover:underline">
              {t("pageNext")}
            </Link>
          ) : null}
        </nav>
      ) : null}

      <p className="jobs-employer-foot">
        <Link href={base}>{company}</Link>
        <Link href={EMPLOYERS_HREF}>{t("employersAll")}</Link>
      </p>
    </div>
  );
}
