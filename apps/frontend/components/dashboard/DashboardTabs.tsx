"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { FileText, Home, Send, Target } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { usePathname } from "@/i18n/navigation";

/**
 * The dashboard's four views, as a strip on a wide screen and as a bottom bar
 * on a phone.
 */

const TABS = [
  { href: "/dashboard", key: "tabOverview", Icon: Home },
  { href: "/dashboard/applications", key: "tabApplications", Icon: Send },
  { href: "/dashboard/matches", key: "tabMatches", Icon: Target },
  { href: "/dashboard/resumes", key: "tabResumes", Icon: FileText },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);
}

export default function DashboardTabs() {
  const t = useTranslations("dashboard");
  const pathname = usePathname();
  const links = useRef<Array<HTMLAnchorElement | null>>([]);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  // Until the first measurement has landed the pill must not animate, or
  // every page load starts with it sliding in from the left edge.
  const [settled, setSettled] = useState(false);

  // Where the pill is drawn, which is not always where the router is. A
  // click starts a navigation that has to render the next view before
  // `pathname` changes; waiting for that leaves the pill sitting still for as
  // long as the fetch takes, which reads as a dead click. So the press moves
  // it at once and the route catches up.
  const [pending, setPending] = useState<number | null>(null);
  const routed = TABS.findIndex((tab) => isActive(pathname, tab.href));
  const index = pending ?? routed;

  // Cleared during render rather than in an effect -- the same shape Nav uses
  // for its drawer, and what `react-hooks/set-state-in-effect` asks for: the
  // route arriving IS the news, so there is nothing to synchronise after it.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setPending(null);
  }

  useLayoutEffect(() => {
    const el = index >= 0 ? links.current[index] : null;
    if (!el) {
      setPill(null);
      return;
    }
    const measure = () => setPill({ x: el.offsetLeft, w: el.offsetWidth });
    measure();
    const frame = requestAnimationFrame(() => setSettled(true));
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // CJK falls back to a different face until the webfont lands, and the
    // tab is a different width under each.
    document.fonts?.ready.then(measure).catch(() => {});
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [index, pathname]);

  return (
    <>
      <nav aria-label={t("tabsLabel")} className="hidden bg-paper pt-7 pb-3 sm:block">
        <div className="relative mx-auto flex max-w-5xl justify-center gap-1 px-4 sm:px-5">
          {pill ? (
            <span
              aria-hidden="true"
              className="rr-tabpill"
              data-settled={settled ? "" : undefined}
              style={{ width: `${pill.w}px`, transform: `translateX(${pill.x}px)` }}
            />
          ) : null}
          {TABS.map((tab, i) => {
            const active = i === index;
            return (
              <Link
                key={tab.href}
                ref={(node) => {
                  links.current[i] = node;
                }}
                href={tab.href}
                onPointerDown={() => setPending(i)}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "rr-tab relative z-10 inline-flex items-center gap-2.5 whitespace-nowrap rounded-full px-6 py-2 text-sm font-semibold text-foreground"
                    : "rr-tab relative z-10 inline-flex items-center gap-2.5 whitespace-nowrap rounded-full px-6 py-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
                }
              >
                <tab.Icon className="size-4 shrink-0" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                {t(tab.key)}
              </Link>
            );
          })}
        </div>
      </nav>

      <nav aria-label={t("tabsLabel")} className="rr-tabbar flex sm:hidden">
        {TABS.map(({ href, key, Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold text-foreground"
                  : "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium text-muted-foreground"
              }
            >
              <Icon className="size-5" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
              {t(key)}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
