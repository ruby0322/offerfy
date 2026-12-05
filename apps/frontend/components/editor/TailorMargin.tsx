"use client";

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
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
  type TailorAction,
  type TailorActionList,
  type TailorCardActions,
  type TailorRequirementMap,
  type TailorReviewItem,
  tailorAffordances,
} from "@/lib/tailor-actions";
import { marginQuotes } from "@/lib/tailor-margin";
import {
  addDismissed,
  dismissedInPass,
  loadDismissed,
  removeDismissed,
  saveDismissed,
  undoableDismissal,
  visibleGroups,
} from "@/lib/tailor-dismissed";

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
 *
 * **It is a list to work through, not an announcement.** The pass persists now
 * (`tailor-margin.ts`), so the column outlives the turn that made it and each card
 * leaves when the reader says so. The dismissals are per resume and kept in
 * `localStorage` (`tailor-dismissed.ts`), so a list half worked through is still
 * half worked through tomorrow.
 *
 * Undo lives in the column's own header, never on the card. A dismissed card is
 * unmounted by the very act that would need undoing, so an undo inside it dies
 * exactly when it is wanted -- the same trap the dashboard's row undo fell into.
 * When the last card goes the column goes with it, except in the mount where the
 * dismissal happened: there the header stays by itself, so the one mis-tap that
 * empties the list is recoverable without being a line of chrome that never leaves.
 */
export default function TailorMargin({
  resumeId,
  map,
  list,
  currentSource,
  actions,
  hovered,
  shown,
  onHover,
}: {
  /** Which resume's dismissals to read and write; they are per resume. */
  resumeId: string;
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
  const all = useMemo(() => buildTailorReview(map, list), [map, list]);

  // Read once per mount rather than on every render: `localStorage` is synchronous
  // and this component renders on every hover. Switching resumes without leaving
  // the editor has to re-read it, and the caller keys this component on `resumeId`
  // for exactly that -- a fresh mount runs the initialiser again, which is the
  // honest way to reset state on a prop change.
  const [dismissed, setDismissed] = useState<string[]>(() => loadDismissed(resumeId));
  /** Whether a card was put away in THIS mount; see the header's lone-undo case. */
  const [touched, setTouched] = useState(false);

  // Written from the handler with the value it computed, not from an effect on
  // `dismissed`: an effect would also fire on the render where `resumeId` has
  // changed but the reload above has not run yet, and write this resume's list
  // under the next resume's key.
  const commit = useCallback(
    (next: string[]) => {
      setDismissed(next);
      saveDismissed(resumeId, next);
    },
    [resumeId],
  );

  const hidden = useMemo(() => new Set(dismissed), [dismissed]);
  const groups = useMemo(() => visibleGroups(all, hidden), [all, hidden]);
  const putAway = dismissedInPass(all, hidden);
  const undoKey = undoableDismissal(all, dismissed);

  const onDismiss = useCallback(
    (key: string) => {
      setTouched(true);
      commit(addDismissed(dismissed, key));
    },
    [commit, dismissed],
  );

  // Nothing left to show, and nothing was put away here to take back: the column
  // has no reason to hold 21rem of the window.
  if (groups.length === 0 && !(touched && undoKey)) return null;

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
      {/* Above the list, because the card this would bring back is not in the list
          to put it on. */}
      {putAway > 0 && undoKey ? (
        <div className="flex items-center justify-between gap-2 px-1 pb-2">
          <span className="text-[11px] text-muted-foreground">
            {t("reqDismissedCount", { count: putAway })}
          </span>
          <button
            type="button"
            data-testid="tailor-margin-undo"
            className="rounded px-1 text-[11px] font-medium text-clay underline-offset-2 hover:underline"
            onClick={() => commit(removeDismissed(dismissed, undoKey))}
          >
            {t("reqUndoDismiss")}
          </button>
        </div>
      ) : null}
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
                  onDismiss={onDismiss}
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
  onDismiss,
}: {
  item: TailorReviewItem;
  currentSource: string;
  actions: TailorCardActions;
  hovered: boolean;
  onHover: (key: string | null, quotes: string[]) => void;
  onDismiss: (dismissKey: string) => void;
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
      <div className="flex items-start gap-1">
        <p className="min-w-0 flex-1 text-[13px] leading-[1.6] text-foreground">
          {item.heading}
        </p>
        {/* Shown with the card's own hover state rather than a CSS `:hover`, so it
            appears for a keyboard focus too -- the card's `onFocus` raises the same
            state. Always there on a touch screen, which has no hover to reveal it. */}
        <button
          type="button"
          aria-label={t("reqDismiss")}
          title={t("reqDismiss")}
          data-testid="tailor-margin-dismiss"
          className={cn(
            "-mt-0.5 -mr-1 shrink-0 rounded p-1 text-muted-foreground transition hover:text-foreground coarse:opacity-100",
            hovered ? "opacity-100" : "opacity-0",
          )}
          onClick={() => onDismiss(item.dismissKey)}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1 border-l-2 border-rule pl-2.5 text-[11.5px] leading-[1.65] text-muted-foreground">
        {evidence}
      </p>

      {item.actions.map((action) => (
        <ActionRow
          key={action.id}
          action={action}
          currentSource={currentSource}
          actions={actions}
        />
      ))}
    </div>
  );
}

/**
 * One suggestion's ways in: the replies it offers, then the rewrite it carries.
 *
 * Both, when the model sent both. This used to be an either/or chain with the
 * replies first, so a requirement answered with a question AND a concrete
 * rewrite drew the question and returned -- the diff under it was never
 * reached, and an apply button the model had done the work to earn could not
 * be got at in this view at all. The rewrite goes below the replies rather
 * than above them because the card is read as a sentence: what they asked for,
 * what your resume says, what you can say back, and then the change.
 *
 * `tailorAffordances` is the one answer to what a suggestion offers, so the
 * margin and the thread cannot disagree about it again.
 */
function ActionRow({
  action,
  currentSource,
  actions,
}: {
  action: TailorAction;
  currentSource: string;
  actions: TailorCardActions;
}) {
  const t = useTranslations("editor");
  const ways = tailorAffordances(action);
  const lines = ways.rewrite ? lineDiff(action.before!, action.after!) : [];
  const control = ways.rewrite ? (
    <ApplyControl
      action={action}
      currentSource={currentSource}
      actions={actions}
      applyLabel={t("actionApply")}
      appliedLabel={t("actionApplied")}
      askAgentLabel={t("actionAskAgent")}
    />
  ) : null;

  return (
    <>
      {ways.asks.length > 0 ? (
        <div className="mt-2 flex flex-col items-start gap-1">
          {ways.asks.map((ask) => (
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
      ) : ways.agent ? (
        // Nothing to apply and no reply to tap -- including the card whose
        // asks were all templates and got dropped on the way out, which is
        // the one that used to be left with the agent as its only door.
        <div className="mt-2 flex flex-wrap items-start gap-1">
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
      ) : null}
      {lines.length > 0 ? (
        <div className="mt-1.5">
          <EditDiff lines={lines} action={control} defaultOpen actionAlign="start" />
        </div>
      ) : control ? (
        <div className="mt-1.5 flex">{control}</div>
      ) : null}
    </>
  );
}
