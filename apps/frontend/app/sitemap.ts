import type { MetadataRoute } from "next";
import { listPosts } from "@/lib/blog/load";
import {
  EMPLOYER_ROLES_PER_PAGE,
  EMPLOYERS_HREF,
  employerRolesHref,
} from "@/lib/employers";
import { JOB_BOARDS } from "@/lib/job-boards";
import { fetchJobEmployers, JOB_LIST_DEFAULT_LIMIT } from "@/lib/jobs";
import { languageAlternates, pageUrl } from "@/lib/seo";
import { routing } from "@/i18n/routing";

/**
 * Rendered per request, not at build.
 *
 * The employer pages below come from the live catalog (one URL per employer
 * with something open), so a build-time snapshot would be a list of whoever
 * was hiring the day we deployed -- and, if the backend were not reachable
 * during the build, a sitemap silently missing every employer until the next
 * deploy. The file is small and a crawler asks for it rarely.
 */
export const dynamic = "force-dynamic";

function entry(
  href: string,
  lastModified?: Date,
): MetadataRoute.Sitemap[number] {
  const languages = languageAlternates(href);
  return {
    url: pageUrl(href, routing.defaultLocale),
    ...(lastModified ? { lastModified } : {}),
    alternates: { languages },
  };
}

/**
 * One URL in one locale, with no hreflang set.
 *
 * For the pages whose body is the employer's own text rather than anything we
 * translate: they declare a single canonical locale, so offering the other two
 * here would be asking Googlebot to crawl three copies of a page that admits
 * to being one. See canonicalLocale in lib/seo.ts.
 */
function canonicalEntry(href: string): MetadataRoute.Sitemap[number] {
  return { url: pageUrl(href, routing.defaultLocale) };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = listPosts();
  const staticPaths = ["/", "/terms", "/privacy", "/usage", "/pricing", "/blog", "/jobs", "/about", "/contact", "/mcp"];
  const items = staticPaths.map((href) => entry(href));
  // The curated boards. They are the reason those pages exist rather than
  // query strings: a sitemap cannot carry /jobs?seniority=intern.
  for (const board of JOB_BOARDS) {
    items.push(entry(`/jobs/${board.slug}`));
  }
  // One page per employer with a live posting. Nothing is prerendered for
  // these, and an employer who stops hiring 404s -- so the list is fetched
  // here rather than derived from the board file, which would keep naming
  // employers whose postings have all closed.
  items.push(entry(EMPLOYERS_HREF));
  const { items: employers } = await fetchJobEmployers();
  for (const employer of employers) {
    items.push(entry(`${EMPLOYERS_HREF}/${employer.slug}`));
    // The crawlable hubs: ~300 pages across 95 employers that between them
    // link every one of the ~21k postings on a clean path. They are listed
    // here because they are the whole point -- the postings' own sitemap
    // entries have no internal links behind them, and a sitemap-only URL is
    // the lowest-priority thing Google has.
    //
    // Skipped for an employer the base page already covers whole: with 20 or
    // fewer postings, page 1 of the hub would be a second copy of a page that
    // already lists all of them, and the route stays reachable from that page
    // for anyone who follows the link.
    if (employer.open_count <= JOB_LIST_DEFAULT_LIMIT) continue;
    const pages = Math.ceil(employer.open_count / EMPLOYER_ROLES_PER_PAGE);
    for (let page = 1; page <= pages; page += 1) {
      items.push(canonicalEntry(employerRolesHref(employer.slug, page)));
    }
  }
  for (const post of posts) {
    const lastModified = new Date(`${post.updatedAt ?? post.publishedAt}T00:00:00Z`);
    items.push(entry(`/blog/${post.slug}`, lastModified));
  }
  return items;
}
