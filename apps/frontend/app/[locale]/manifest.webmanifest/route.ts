import { getTranslations } from "next-intl/server";
import { resolveLocale } from "@/lib/locale";
import { webManifest } from "@/lib/pwa";
import { EMPLOYER_COUNT } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
};

/**
 * One manifest per locale. See lib/pwa.ts for why it is not a single root one.
 *
 * A route handler rather than Next's `app/manifest.ts` convention, for the two
 * reasons app/robots.txt/route.ts gives: the convention is root-only, so it
 * could not read the locale, and it serves `max-age=0, must-revalidate`.
 *
 * The path keeps its `.webmanifest` extension so the middleware skips it --
 * the matcher excludes anything containing a dot -- which is what stops
 * `/manifest.webmanifest` being 308'd into a locale and `/zh-TW/...` being
 * rewritten for an agent that asked for Markdown.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: Props) {
  const { locale: localeParam } = await params;
  const locale = resolveLocale(localeParam);
  const t = await getTranslations({ locale, namespace: "pwa" });
  const manifest = webManifest(locale, {
    name: t("name"),
    shortName: t("shortName"),
    description: t("description", { count: EMPLOYER_COUNT }),
    shortcuts: { jobs: t("shortcuts.jobs"), start: t("shortcuts.start") },
  });
  return new Response(`${JSON.stringify(manifest, null, 2)}\n`, {
    headers: {
      // The registered type. `application/json` works in Chrome and is
      // refused by the spec's own validators.
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
