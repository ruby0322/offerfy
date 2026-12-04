"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { importErrorKey } from "@/lib/import-progress";
import type { ImportOverlayStage, ImportOverlayView } from "@/lib/import-overlay";

type Props = {
  view: ImportOverlayView;
  /** Seconds since the run's turn started. The shell owns the clock, the same
   *  way it does for the panel's card. */
  elapsedSeconds: number;
  /** A Retry/Resume click is still in flight; the button goes inert so a second
   *  click cannot race the first into the backend's 409. */
  actionPending?: boolean;
  onAction: () => void;
  onDismiss: () => void;
};

/**
 * The import run, drawn over the resume.
 *
 * This is the full view's answer to `ImportProgressCard`: the same run, in the
 * one band of space the collapsed editor has for it. The card lists the plan;
 * this names the step in flight and draws the rest as a bar, because the plan
 * can be fifteen lines long and this sits on top of somebody's document.
 *
 * **The motion is the point, not decoration.** An import is minutes of silence
 * broken by a step completing. Three things move, and each one answers a
 * question a still card left open:
 *
 * - The **stripe** between what is finished and what is in flight drifts
 *   continuously. It says *alive* during the thirty seconds a single section
 *   takes, which is the stretch that read as hung.
 * - The **stage line** slides in when, and only when, the run starts something
 *   new (keyed on `view.stageKey`). It says *moving*, and it is the only place
 *   the agent's own words for the step appear.
 * - The **ring** around the mark pulses while a run is live and stops the
 *   instant it is not, so a finished or dead run is distinguishable from a live
 *   one at a glance rather than by reading.
 *
 * All three are off under `prefers-reduced-motion` (see globals.css); the bar
 * still fills and the words still change, they just do not travel to get there.
 */
export default function ImportProgressOverlay({
  view,
  elapsedSeconds,
  actionPending,
  onAction,
  onDismiss,
}: Props) {
  const t = useTranslations("editor");
  const {
    phase,
    settledFraction,
    activeFraction,
    indeterminate,
    doneCount,
    totalCount,
    stage,
    stageKey,
    error,
    action,
    dismissible,
  } = view;

  // A translated line from the stored code, never the code itself: the raw
  // value leaks our storage-key shape. See `importErrorKey`.
  const errorText = importErrorKey(error);

  const title =
    phase === "done"
      ? t("importDoneTitle", { count: doneCount })
      : phase === "failed"
        ? t("importFailedTitle")
        : phase === "stale"
          ? t("importStaleTitle")
          : t("importTitle");

  const stageText = stageLabel(stage, {
    reading: t("importWorking"),
    unlabelled: t("importUnlabelledStep"),
    renderCheck: t("importRenderCheckActive"),
    repairing: t("importRenderCheckRepairing"),
  });

  const running = phase === "running";
  const settledPct = `${(settledFraction * 100).toFixed(1)}%`;
  const activePct = `${(activeFraction * 100).toFixed(1)}%`;

  return (
    <div
      className="import-overlay"
      data-testid="import-progress-overlay"
      data-phase={phase}
      // Every mark in here is aria-hidden and the bar is the whole message, so
      // without this a screen reader is told nothing at all while a run works.
      role="status"
      aria-live="polite"
    >
      <div className="flex items-baseline gap-2">
        <span className="import-overlay-mark" data-phase={phase} aria-hidden="true">
          {phase === "done" ? (
            <Check className="import-overlay-mark-icon size-3.5 text-success" />
          ) : phase === "failed" ? (
            <X className="import-overlay-mark-icon size-3.5 text-destructive" />
          ) : phase === "stale" ? (
            <AlertTriangle className="import-overlay-mark-icon size-3.5 text-warn" />
          ) : (
            <span className="import-overlay-dot" />
          )}
        </span>
        <span className="min-w-0 flex-1 text-sm font-medium tracking-tight text-foreground">
          {title}
        </span>
        {running && totalCount > 0 ? (
          <span
            data-testid="import-overlay-count"
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {doneCount} / {totalCount}
          </span>
        ) : null}
        {dismissible ? (
          <button
            type="button"
            className="import-overlay-dismiss"
            data-testid="import-overlay-dismiss"
            aria-label={t("importOverlayDismiss")}
            title={t("importOverlayDismiss")}
            onClick={onDismiss}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* The text rows are indented to where the title's own words start, past
          the mark. The two filled rows -- this error band and the bar -- are
          not: they mean something by their width, so they span the card. */}
      {errorText ? (
        <p className="import-overlay-error">{t(errorText)}</p>
      ) : stageText ? (
        /* Keyed by the stage, so the entrance plays once per step rather than on
           every snapshot the stream delivers. */
        <p
          key={stageKey}
          className="import-overlay-stage import-overlay-indent"
          data-testid="import-overlay-stage"
        >
          {stageText}
        </p>
      ) : null}

      <div
        className="import-overlay-track"
        data-indeterminate={indeterminate ? "true" : undefined}
        // A determinate bar gets the real numbers; an undeclared plan has none
        // to give, so it announces itself as busy instead of as 0%.
        {...(indeterminate
          ? { "aria-busy": true }
          : {
              role: "progressbar",
              "aria-valuemin": 0,
              "aria-valuemax": totalCount || 1,
              "aria-valuenow": doneCount,
              "aria-label": t("importTitle"),
            })}
      >
        {/* The step in flight: drawn from the end of the finished work to the end
            of that step, as motion rather than as fill. It is deliberately NOT
            counted as progress -- half-filling a bar for a step that has not
            landed is the kind of lie that reads as a bug when the number beside
            it disagrees. */}
        <span
          className="import-overlay-active"
          style={
            indeterminate
              ? undefined
              : { left: settledPct, width: `calc(${activePct} - ${settledPct})` }
          }
          aria-hidden="true"
        />
        <span
          className="import-overlay-settled"
          data-testid="import-overlay-fill"
          style={{ width: indeterminate ? "0%" : settledPct }}
          aria-hidden="true"
        />
      </div>

      <div className="import-overlay-indent flex items-center gap-2 text-xs text-muted-foreground">
        {phase === "running" || phase === "done" ? (
          <span className="tabular-nums">{t("importElapsed", { seconds: elapsedSeconds })}</span>
        ) : (
          <span>{t("importNothingLost", { count: doneCount })}</span>
        )}
        {action ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ml-auto h-7 shrink-0 px-2.5 text-xs"
            data-testid={`import-overlay-${action}`}
            disabled={actionPending}
            onClick={onAction}
          >
            {action === "retry" ? t("importRetry") : t("importResume")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

type StageLabels = {
  reading: string;
  unlabelled: string;
  renderCheck: string;
  repairing: string;
};

/**
 * The stage's words.
 *
 * The render check and an unnamed edit both take their text from here rather
 * than from the server: the backend writes the render-check step with an empty
 * label on purpose (see `RENDER_CHECK_KEY`), and this card renders in three
 * languages.
 */
export function stageLabel(
  stage: ImportOverlayStage | null,
  labels: StageLabels,
): string | null {
  if (!stage) return null;
  if (stage.kind === "reading") return labels.reading;
  if (stage.kind === "renderCheck") {
    return stage.repairing ? labels.repairing : labels.renderCheck;
  }
  return stage.unlabelled ? labels.unlabelled : stage.label;
}
