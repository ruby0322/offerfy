"use client";

import { Link2, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import AccessControls from "@/components/editor/AccessControls";
import type { ShareState } from "@/lib/api";

type Props = {
  resumeId: string;
  signedIn: boolean | null;
  share: ShareState | null;
  busy?: boolean;
  onSetPublic: (isPublic: boolean) => void;
};

/**
 * Who can see this resume, reachable from the header.
 *
 * The same controls live in the settings tab, which is where someone goes to
 * change the document's own details. This is for the other moment: the link is
 * wanted *now*, with the resume on screen, and a tab switch away from it to
 * find out whether it is even public is a detour.
 */
export default function AccessPopover({
  resumeId,
  signedIn,
  share,
  busy,
  onSetPublic,
}: Props) {
  const t = useTranslations("editor");
  const isPublic = share?.public ?? false;
  // A link rather than a globe: below sm: the trigger is the icon alone, and
  // a globe one button along from the locale switcher's globe is a coin toss.
  // It is also the truer word -- public here means "anyone with the link".
  const Icon = isPublic ? Link2 : Lock;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          data-testid="access-popover-trigger"
          aria-label={t("accessMenu")}
          className="gap-1.5"
        >
          <Icon aria-hidden="true" />
          <span className="hidden sm:inline">{t("accessMenu")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(22rem,calc(100vw-1.5rem))] p-3"
        data-testid="access-popover"
      >
        {/* The popover is named after the button that opened it; the same
            controls sit under 分享 in the settings tab. */}
        <h3 className="text-sm font-medium">{t("accessMenu")}</h3>
        <p className="mt-1 mb-3 text-xs text-muted-foreground">
          {signedIn === false ? t("settingsSignInHint") : t("settingsShareHint")}
        </p>
        <AccessControls
          resumeId={resumeId}
          signedIn={signedIn}
          share={share}
          busy={busy}
          onSetPublic={onSetPublic}
          layout="stack"
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
