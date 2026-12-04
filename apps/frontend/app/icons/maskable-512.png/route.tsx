import { ImageResponse } from "next/og";
import { brandMark, ICON_CACHE_CONTROL, MARK_MASKABLE } from "@/lib/brand-mark";

/** Per request, for the reason in app/icons/icon-192.png/route.tsx. */
export const dynamic = "force-dynamic";

export function GET() {
  return new ImageResponse(brandMark({ size: 512, ...MARK_MASKABLE }), {
    width: 512,
    height: 512,
    headers: { "Cache-Control": ICON_CACHE_CONTROL },
  });
}
