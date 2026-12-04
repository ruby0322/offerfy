"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, ArrowRight, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import EmployerLogo from "@/components/jobs/EmployerLogo";
import type { TailorOverlayView } from "@/lib/tailor-overlay";
import type { TailorStepKey } from "@/lib/tailor-run";

type Props = {
  view: TailorOverlayView;
  /** Seconds since the pass started. The shell owns the clock, the same way
   *  it does for the import's. */
  elapsedSeconds: number;
  /** A Run-again click is still in flight; the button goes inert so a second
   *  click cannot race the first into the backend's 409. */
  actionPending?: boolean;
  /** Run again (`retry`), or go and read the suggestions (`thread`). */
  onAction: () => void;
  onDismiss: () => void;
};

/**
 * The tailor pass, drawn over the resume.
 *
 * This is the full view's answer to `TailorRunCard`, and it exists for the
 * reason the import's overlay does: the card lives inside the chat panel,
 * the panel is collapsed by default, and a phone has no panel at all -- so
 * for most people the pass said nothing, for sixty to ninety seconds, while
 * holding the composer shut. The editor used to force the panel open to fix
 * that, which answered "show me the work" by taking the document away.
 *
 * **The chain is the message.** Four nodes on a rail: read the resume, read
 * the posting, match them, propose. The order IS the explanation of what a
 * tailor pass is, and most people are watching one for the first time.
 *
 * Three things move, and each answers a question a still card leaves open:
 *
 * - The **rail leaving the working stage** carries a travelling dash. That is
 *   the hero mockup's lit line turned into a connector -- there it ties an
 *   edit to the page it changed, here it ties a finished stage to the one
 *   being worked towards. It says *alive* across the thirty seconds a single
 *   stage takes, which is the stretch that reads as hung.
 * - The **working node** breathes, so the stage in flight is findable without
 *   reading four labels. It is also the only sign of life on `proposing`, the
 *   longest stage, which has no rail after it to move.
 * - The **sentence** under the rail slides in when, and only when, the pass
 *   enters a new stage (keyed on `view.stageKey`).
 *
 * All three are off under `prefers-reduced-motion` (see globals.css); the
 * rail still fills and the words still change, they just do not travel.
 */
export default function TailorProgressOverlay({
  view,
  elapsedSeconds,
  actionPending,
  onAction,
  onDismiss,
}: Props) {
  const t = useTranslations("editor");
  const { mode, nodes, activeKey, doneCount, totalCount, stageKey, job, action, dismissible } =
    view;

  const nodeLabels: Record<TailorStepKey, string> = {
    read_resume: t("tailorNodeReadResume"),
    read_job: t("tailorNodeReadJob"),
    mapping: t("tailorNodeMapping"),
    proposing: t("tailorNodeProposing"),
  };
  const stageLines: Record<TailorStepKey, string> = {
    read_resume: t("tailorStageReadResume"),
    read_job: t("tailorStageReadJob"),
    mapping: t("tailorStageMapping"),
    proposing: t("tailorStageProposing"),
  };

  const title =
    mode === "done"
      ? t("tailorRunDone")
      : mode === "failed"
        ? t("tailorRunFailed")
        : mode === "stale"
          ? t("tailorRunStale")
          : t("tailorOverlayWorking");

  // One sentence under the rail: the stage in flight while there is one, and
  // otherwise the ending's own explanation. Never both -- this card sits on
  // top of somebody's document.
  const line = activeKey
    ? stageLines[activeKey]
    : mode === "stale"
      ? t("tailorRunStaleHint")
      : mode === "failed"
        ? t("tailorRunFailedHint")
        : mode === "done"
          ? t("tailorOverlayDoneHint")
          : null;

  const running = mode === "running";

  return (
    <div
      className="run-overlay tailor-overlay"
      data-testid="tailor-progress-overlay"
      // The same attribute the import card uses, because the shared chrome
      // (the border tint, the mark well's ring) keys off it.
      data-phase={mode}
      // Every mark in here is aria-hidden and the rail carries the state, so
      // without this a screen reader is told nothing at all while a pass works.
      role="status"
      aria-live="polite"
    >
      <div className="flex items-baseline gap-2">
        <span className="run-overlay-mark" data-phase={mode} aria-hidden="true">
          {mode === "done" ? (
            <Check className="run-overlay-mark-icon size-3.5 text-success" />
          ) : mode === "failed" ? (
            <X className="run-overlay-mark-icon size-3.5 text-destructive" />
          ) : mode === "stale" ? (
            <AlertTriangle className="run-overlay-mark-icon size-3.5 text-warn" />
          ) : (
            <span className="run-overlay-dot" />
          )}
        </span>
        <span className="min-w-0 flex-1 text-sm font-medium tracking-tight text-foreground">
          {title}
        </span>
        {running ? (
          <span
            data-testid="tailor-overlay-count"
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {doneCount} / {totalCount}
          </span>
        ) : null}
        {dismissible ? (
          <button
            type="button"
            className="run-overlay-dismiss"
            data-testid="tailor-overlay-dismiss"
            aria-label={t("importOverlayDismiss")}
            title={t("importOverlayDismiss")}
            onClick={onDismiss}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* What it is tailoring FOR. Not a link, unlike the panel's card: this
          one is a layer over the resume and a navigation out of the editor
          mid-pass is not something to put under a reader's cursor. A tailor
          started from the editor's own dialog has no posting, and then this
          row is simply absent rather than invented from the resume title. */}
      {job ? (
        <div className="tailor-overlay-role run-overlay-indent" data-testid="tailor-overlay-role">
          <EmployerLogo company={job.company} size="xs" />
          <span className="min-w-0 truncate">
            <span className="text-foreground">{job.title}</span>
            <span className="text-muted-foreground">
              {" · "}
              {job.company}
              {job.location ? ` · ${job.location}` : null}
              {job.is_active ? null : ` · ${t("tailorRunJobClosed")}`}
            </span>
          </span>
        </div>
      ) : null}

      {/* The chain. Full-bleed rather than indented like the text rows: its
          width is what it means. */}
      <ol className="tailor-overlay-chain" data-testid="tailor-overlay-chain" aria-hidden="true">
        {nodes.map((node) => (
          <li key={node.key} className="tailor-overlay-link" data-status={node.status}>
            <span className="tailor-overlay-node-row">
              <span className="tailor-overlay-node" data-status={node.status} />
              {node.linkAfter ? (
                <span className="tailor-overlay-rail" data-status={node.linkAfter} />
              ) : null}
            </span>
            <span className="tailor-overlay-node-label">{nodeLabels[node.key]}</span>
          </li>
        ))}
      </ol>

      <div className="run-overlay-indent flex items-baseline gap-3">
        {line ? (
          /* Keyed by the stage, so the entrance plays once per stage rather
             than on every snapshot the stream delivers. */
          <p key={stageKey} className="run-overlay-stage" data-testid="tailor-overlay-stage">
            {line}
          </p>
        ) : (
          <span className="min-w-0 flex-1" />
        )}
        {running || mode === "done" ? (
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {t("importElapsed", { seconds: elapsedSeconds })}
          </span>
        ) : null}
        {action ? (
          <Button
            type="button"
            size="sm"
            variant={action === "thread" ? "default" : "outline"}
            className="h-7 shrink-0 px-2.5 text-xs"
            data-testid={`tailor-overlay-${action}`}
            disabled={actionPending}
            onClick={onAction}
          >
            {action === "thread" ? (
              <>
                {t("tailorOverlaySeeSuggestions")}
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </>
            ) : (
              t("tailorRunRetry")
            )}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
