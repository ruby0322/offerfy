import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import EmployerRoles from "@/components/jobs/EmployerRoles";
import { EMPLOYER_ROLES_PER_PAGE, employerRolesHref } from "@/lib/employers";
import { routing } from "@/i18n/routing";
import { resolveLocale } from "@/lib/locale";
import { fetchJobEmployer, fetchJobListAt } from "@/lib/jobs";
import { pageMetadata } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string; slug: string; n: string }>;
};

/** The page number, or null for anything that is not a positive integer. */
function pageNumber(raw: string): number | null {
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) ? n : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: localeParam, slug, n } = await params;
  const locale = resolveLocale(localeParam);
  const page = pageNumber(n);
  if (page === null) return {};
  const profile = await fetchJobEmployer(slug);
  if (!profile) return {};
  const t = await getTranslations({ locale, namespace: "jobs" });
  return pageMetadata({
    locale,
    href: employerRolesHref(profile.slug, page),
    title: t("employerRolesMetaTitle", { company: profile.company, page }),
    description: t("employerRolesMetaDescription", { company: profile.company, page }),
    // A list of the employer's own posting titles: the same list under all
    // three locales, so one canonical and no hreflang set, exactly as the
    // postings themselves do. See lib/seo.ts.
    canonicalLocale: routing.defaultLocale,
  });
}

/**
 * Page `n` of one employer's postings, as plain crawlable links.
 *
 * Self-canonical per page -- page 2 does NOT canonicalise to page 1, which
 * would tell Google the other 100 postings are not on a page of their own and
 * drop them. The series is linked prev/next with first and last always
 * reachable; see components/jobs/EmployerRoles.tsx for why these pages exist
 * at all.
 *
 * Paged by offset rather than by cursor, because a crawler arrives holding a
 * page number and nothing else.
 */
export default async function EmployerRolesPage({ params }: Props) {
  const { locale: localeParam, slug, n } = await params;
  const locale = resolveLocale(localeParam);
  setRequestLocale(locale);

  const page = pageNumber(n);
  if (page === null) notFound();

  const profile = await fetchJobEmployer(slug);
  if (!profile) notFound();

  const list = await fetchJobListAt(
    { company: [profile.company] },
    (page - 1) * EMPLOYER_ROLES_PER_PAGE,
    EMPLOYER_ROLES_PER_PAGE,
  );
  // An out-of-range page is a 404, not an empty list: an empty page 40 that
  // answered 200 would be 200 more thin URLs for every employer.
  if (list.items.length === 0) notFound();
  const pages = Math.max(1, Math.ceil(list.total / EMPLOYER_ROLES_PER_PAGE));

  return (
    <div className="landing-page">
      <Nav variant="landing" />
      <main>
        <EmployerRoles
          company={profile.company}
          slug={profile.slug}
          page={page}
          pages={pages}
          perPage={EMPLOYER_ROLES_PER_PAGE}
          total={list.total}
          items={list.items}
        />
      </main>
      <Footer variant="landing" />
    </div>
  );
}
