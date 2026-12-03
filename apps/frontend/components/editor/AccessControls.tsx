"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import type { ShareState } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * The link a shared resume is served at.
 *
 * Origin-relative, so a preview deployment hands out its own host rather than
 * the production one. Only ever called from a rendered control, which on the
 * server is either unmounted (the popover) or on an inactive tab.
 */
export function shareUrl(token: string): string {
  if (typeof window === "undefined") return `/s/${token}`;
  return new URL(`/s/${token}`, window.location.origin).href;
}

type Props = {
  resumeId: string;
  /** null while the account is still unknown: show neither the toggle nor the sign-in link. */
  signedIn: boolean | null;
  share: ShareState | null;
  busy?: boolean;
  onSetPublic: (isPublic: boolean) => void;
  /**
   * "row" lets the link and its copy button sit side by side on a wide screen,
   * which is what the settings card has room for; the header popover is 22rem
   * at every width, so it always stacks.
   */
  layout?: "row" | "stack";
};

/**
 * Who can see this resume, and the link that serves it.
 *
 * Both the settings tab's sharing card and the header's access popover render
 * this, over share state the shell owns -- two copies of the state would mean
 * the tab showing 私人 after the popover made it public.
 */
export default function AccessControls({
  resumeId,
  signedIn,
  share,
  busy,
  onSetPublic,
  layout = "row",
}: Props) {
  const t = useTranslations("editor");
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    if (!share?.token) return;
    try {
      await navigator.clipboard.writeText(shareUrl(share.token));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (signedIn === false) {
    return (
      <Link href={`/login?next=/editor/${resumeId}`} className="rr-btn inline-flex">
        {t("settingsSignIn")}
      </Link>
    );
  }
  if (!signedIn) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant={share?.public ? "outline" : "default"}
          disabled={busy}
          data-testid="access-private"
          onClick={() => {
            setCopied(false);
            onSetPublic(false);
          }}
        >
          {t("settingsPrivate")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={share?.public ? "default" : "outline"}
          disabled={busy}
          data-testid="access-public"
          onClick={() => {
            setCopied(false);
            onSetPublic(true);
          }}
        >
          {t("settingsPublic")}
        </Button>
      </div>
      {share?.public && share.token ? (
        <div
          className={
            layout === "row" ? "flex flex-col gap-2 sm:flex-row" : "flex flex-col gap-2"
          }
        >
          <input
            className="rr-input min-w-0 flex-1"
            readOnly
            value={shareUrl(share.token)}
            aria-label={t("settingsCopy")}
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button
            type="button"
            size="sm"
            data-testid="access-copy"
            // Stacked, the button would otherwise stretch the popover's full
            // width -- a solid block the eye reaches before the link it is
            // for. It hugs its own label instead.
            className={cn("shrink-0", layout === "stack" && "self-start")}
            onClick={() => void onCopy()}
          >
            {copied ? t("settingsCopied") : t("settingsCopy")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
