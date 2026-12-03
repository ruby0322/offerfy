import { fetchJobSitemapPage } from "@/lib/jobs";
import { pageUrl } from "@/lib/seo";
import { routing } from "@/i18n/routing";

type Props = {
  params: Promise<{ page: string }>;
};

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function GET(_request: Request, { params }: Props) {
  const raw = (await params).page.replace(/\.xml$/i, "");
  const page = Number.parseInt(raw, 10);
  if (!Number.isFinite(page) || page < 0) {
    return new Response("Not found", { status: 404 });
  }
  const data = await fetchJobSitemapPage(page);
  if (!data || (page > 0 && data.items.length === 0)) {
    return new Response("Not found", { status: 404 });
  }
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    // No xhtml namespace: a posting is one page under three URLs rather than
    // three translations, so each `<loc>` is the /en canonical and carries no
    // hreflang set. Listing the alternates here is what put /zh-TW and
    // /zh-CN postings into the crawl queue in the first place.
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const item of data.items) {
    const href = `/jobs/${item.id}`;
    const loc = pageUrl(href, routing.defaultLocale);
    // `content_at`, never `last_seen_at`: the latter is refreshed by every
    // ingest pass, so it made all ~21k URLs here claim to have changed today,
    // every day. Google demotes and then ignores a lastmod that moves without
    // the page moving, which costs these URLs the only prioritisation signal
    // they have. An absent lastmod is better than a false one, so an empty
    // `content_at` emits nothing rather than falling back to today.
    // Guarded, not just read: an API that predates `content_at` sends nothing
    // here, and `undefined.slice` would 500 the whole shard. The frontend has
    // shipped ahead of the API before, and the failure mode for this file has
    // to be a sitemap without lastmod, not a sitemap Google cannot fetch.
    const lastmod = (item.content_at ?? "").slice(0, 10);
    lines.push("  <url>");
    lines.push(`    <loc>${xmlEscape(loc)}</loc>`);
    if (lastmod) {
      lines.push(`    <lastmod>${xmlEscape(lastmod)}</lastmod>`);
    }
    lines.push("  </url>");
  }
  lines.push("</urlset>");
  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
