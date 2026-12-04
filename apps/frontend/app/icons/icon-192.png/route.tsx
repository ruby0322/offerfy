import { ImageResponse } from "next/og";
import { brandMark, ICON_CACHE_CONTROL, MARK_ANY } from "@/lib/brand-mark";

/**
 * Rendered per request, so the Cache-Control below is the one that ships --
 * the same reason app/robots.txt/route.ts gives. Next replaces a prerendered
 * route's header with `max-age=0, must-revalidate`, which for an icon whose
 * path carries no content hash means a revalidation on every manifest parse.
 * The render is three rectangles and happens at install time, not on a page
 * view.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return new ImageResponse(brandMark({ size: 192, ...MARK_ANY }), {
    width: 192,
    height: 192,
    headers: { "Cache-Control": ICON_CACHE_CONTROL },
  });
}
