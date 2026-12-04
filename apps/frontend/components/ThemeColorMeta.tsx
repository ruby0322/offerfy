"use client";

import { useTheme } from "next-themes";
import { useEffect } from "react";
import { THEME_COLOR_DARK, THEME_COLOR_LIGHT } from "@/lib/pwa";

/**
 * Keeps `<meta name="theme-color">` on the theme the page is actually
 * wearing -- the colour mobile Chrome tints its address bar with, and the
 * installed app its title bar.
 *
 * It cannot be declared statically. The obvious spelling, two metas keyed on
 * `prefers-color-scheme`, is wrong here: ThemeProvider sets
 * `defaultTheme="light"`, so someone whose OS is dark and who has never
 * touched the picker reads a light page -- and would have got a near-black
 * bar above it. The theme is a stored choice, not a media query, so the only
 * honest source is what next-themes resolved.
 *
 * The server still renders the light value, which is right: it is what an
 * unconfigured reader gets, and it is what paints before hydration.
 */
export default function ThemeColorMeta() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    meta.setAttribute("content", resolvedTheme === "dark" ? THEME_COLOR_DARK : THEME_COLOR_LIGHT);
  }, [resolvedTheme]);

  return null;
}
