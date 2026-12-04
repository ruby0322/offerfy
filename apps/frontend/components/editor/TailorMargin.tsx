"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import EditDiff from "@/components/editor/EditDiff";
import {
  ApplyControl,
  AskAgentButton,
  AskButton,
  QuoteQuestionButton,
} from "@/components/editor/TailorActionButtons";
import { lineDiff } from "@/lib/edit-diff";
import {
  buildTailorReview,
  openRequirementCount,
  type ReviewGroupKey,
  type TailorActionList,
  type TailorCardActions,
  type TailorRequirementMap,
  type TailorReviewItem,
} from "@/lib/tailor-actions";
import { marginQuotes } from "@/lib/tailor-margin";

/**
 * The tailor pass in the margin of the resume, for the collapsed view only.
 *
 * Same data and same grouping as `TailorReview` -- both call `buildTailorReview`,
 * so the two can never disagree about what is missing -- drawn as a column of
 * cards beside the page instead of as indented text inside the thread. Which one
 * is on screen is a question about the window, not about the pass: see
 * `lib/tailor-margin.ts`.
 *
 * What changes with the move, and why:
 *
 * **A card here is a real card.** The boxes came off inside the chat because nine
 * bordered rectangles stacked in a transcript read as noise. Over the preview the
 * opposite holds: these float on the editor's own background with paper beside
 * them, and without an edge they would look like text spilled onto the desk.
 *
 * **Hover is the join.** The card and the lines it is about are deliberately far
 * apart -- one is the posting's words, the other is the document's -- so the link
 * is made on demand rather than drawn permanently. The quotes come from the data
 * the model already wrote (`marginQuotes`); nothing new is asked of it.
 *
 * **Every rewrite is open.** A margin column is read top to bottom once, and a
 * collapsed diff there is a click between the reader and the only thing on the
 * card that does any work.
 */
export default function TailorMargin({
  map,
  list,
  currentSource,
  actions,
  hovered,
  shown,
  onHover,
}: {
  map: TailorRequirementMap;
  list: TailorActionList | null;
  currentSource: string;
  actions: TailorCardActions;
  /** The card the pointer is on, by `TailorReviewItem.key`. */
  hovered: string | null;
  /** False holds the column off the left edge, so the page sits where it sat. */
  shown: boolean;
  onHover: (key: string | null, quotes: string[]) => void;
}) {
  const t = useTranslations("editor");
  const groups = useMemo(() => buildTailorReview(map, list), [map, list]);

  return (
    // The entrance is a negative left margin rather than a width or a transform:
    // at -21rem the column adds nothing to the centred pair it shares with the
    // page, so the page sits exactly where it sat before the pass; animating it to
    // 0 widens the pair and the page glides right by half of that. No absolute
    // positioning, and nothing to undo when the reader zooms or resizes.
    <aside
      data-testid="tailor-margin"
      className={cn(
        "w-[21rem] shrink-0 transition-[margin-left,opacity] duration-[600ms] ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none",
        // Its own scroller, which is the point of sitting outside the page's.
        // `min-h-0` is what lets it scroll at all -- a stretched flex item's
        // height floor is its content otherwise -- and `overscroll-contain`
        // stops a flick at the end of the cards from carrying the resume with
        // it. Room at the foot for the floating composer, which this column
        // scrolls under: the collapsed view's chrome owns the bottom.
        "min-h-0 overflow-y-auto overscroll-contain pt-2 pr-1 pl-4 pb-40",
        shown ? "ml-0 opacity-100" : "pointer-events-none -ml-[21rem] opacity-0",
      )}
    >
      <p className="px-1 pb-2 text-xs text-muted-foreground">
        {t("reqSummaryOpen", { total: map.total, open: openRequirementCount(map) })}
      </p>
      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <div key={group.key}>
            <GroupHead groupKey={group.key} count={group.items.length} />
            <div className="flex flex-col gap-2">
              {group.items.map((item) => (
                <Card
                  key={item.key}
                  item={item}
                  currentSource={currentSource}
                  actions={actions}
                  hovered={hovered === item.key}
                  onHover={onHover}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

function GroupHead({ groupKey, count }: { groupKey: ReviewGroupKey; count: number }) {
  const t = useTranslations("editor");
  const label = t(
    (
      {
        not_in_resume: "reqGroupNotInResume",
        partly_in_resume: "reqGroupPartly",
        off_resume: "reqGroupOffResume",
        unclear: "reqGroupUnclear",
        other: "reqGroupOther",
        in_resume: "reqGroupInResume",
      } as const
    )[groupKey],
  );
  return (
    <div className="flex items-center gap-2.5 px-1 pb-1.5">
      <span className="whitespace-nowrap font-display text-[13px] leading-none tracking-[0.06em] text-foreground">
        {label}
      </span>
      <span className="h-px flex-1 bg-rule" />
      <span className="font-display text-[13px] leading-none tabular-nums text-muted-foreground">
        {count}
      </span>
    </div>
  );
}

function Card({
  item,
  currentSource,
  actions,
  hovered,
  onHover,
}: {
  item: TailorReviewItem;
  currentSource: string;
  actions: TailorCardActions;
  hovered: boolean;
  onHover: (key: string | null, quotes: string[]) => void;
}) {
  const t = useTranslations("editor");
  const requirement = item.requirement;
  const quotes = useMemo(() => marginQuotes(item), [item]);

  // Same sentence `TailorReview` builds, for the same reasons: an `off_resume`
  // row drops the model's own note, because the note it writes for these is the
  // framing the status exists to remove.
  const quote = requirement?.resumeQuote ?? null;
  const note = requirement?.note ?? null;
  const evidence =
    requirement?.status === "off_resume" ? (
      t("reqOffResumeLead")
    ) : quote ? (
      <>
        {t("reqEvidenceQuote", { text: quote })}
        {note ? `${t("reqEvidenceSep")}${note}` : null}
      </>
    ) : (
      (note ?? item.actions.find((action) => action.why)?.why ?? t("reqQuoteMissing"))
    );

  return (
    <div
      // The hover state is held by the parent rather than read from `:hover`,
      // because the same hover has to light a line on the other side of the
      // window. One source of truth, and the card follows it too.
      onMouseEnter={() => onHover(item.key, quotes)}
      onMouseLeave={() => onHover(null, [])}
      onFocus={() => onHover(item.key, quotes)}
      onBlur={() => onHover(null, [])}
      tabIndex={0}
      data-testid="tailor-margin-card"
      className={cn(
        "rounded-lg border bg-sheet px-3 py-2.5 outline-none transition-[border-color,box-shadow] duration-200",
        hovered
          ? "border-clay shadow-[0_1px_0_color-mix(in_srgb,var(--clay)_30%,transparent)]"
          : "border-rule",
      )}
    >
      <p className="text-[13px] leading-[1.6] text-foreground">{item.heading}</p>
      <p className="mt-1 border-l-2 border-rule pl-2.5 text-[11.5px] leading-[1.65] text-muted-foreground">
        {evidence}
      </p>

      {item.actions.map((action) => {
        const bare = action.before === null || action.after === null;
        if (action.asks.length > 0) {
          return (
            <div key={action.id} className="mt-2 flex flex-col items-start gap-1">
              {action.asks.map((ask) => (
                <AskButton
                  key={ask}
                  text={ask}
                  disabled={actions.disabled}
                  onClick={() => actions.onSend(ask, action)}
                />
              ))}
              {/* The answer none of the canned ones is. Last, and quiet: it is
                  the way out for the person the guesses did not fit. */}
              <QuoteQuestionButton
                label={t("actionQuoteQuestion")}
                disabled={actions.disabled}
                onClick={() => actions.onQuote(action)}
              />
            </div>
          );
        }
        if (bare) {
          // Nothing to apply and no reply to tap -- including the card whose
          // asks were all templates and got dropped on the way out, which is
          // the one that used to be left with the agent as its only door.
          return (
            <div key={action.id} className="mt-2 flex flex-wrap items-start gap-1">
              <QuoteQuestionButton
                label={t("actionQuoteQuestion")}
                disabled={actions.disabled}
                onClick={() => actions.onQuote(action)}
              />
              <AskAgentButton
                label={t("actionAskAgent")}
                disabled={actions.disabled}
                onClick={() => actions.onAsk(action)}
              />
            </div>
          );
        }
        const lines = lineDiff(action.before!, action.after!);
        const control = (
          <ApplyControl
            action={action}
            currentSource={currentSource}
            actions={actions}
            applyLabel={t("actionApply")}
            appliedLabel={t("actionApplied")}
            askAgentLabel={t("actionAskAgent")}
          />
        );
        if (lines.length === 0) {
          return control ? (
            <div key={action.id} className="mt-1.5 flex">
              {control}
            </div>
          ) : null;
        }
        return (
          <div key={action.id} className="mt-1.5">
            <EditDiff lines={lines} action={control} defaultOpen actionAlign="start" />
          </div>
        );
      })}
    </div>
  );
}
