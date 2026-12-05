"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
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
  applyState,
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

/**
 * The posting's requirements, what the resume says about each, and what to do
 * about the ones it does not -- in one card.
 *
 * It used to be two. `map_jd_requirements` drew a three-column table and
 * `propose_resume_actions` drew a list of boxes below it, and the reader had
 * to do the join themselves: the rewrite that answers "Understanding of
 * networking, databases, and APIs" sat eighty pixels below the row that named
 * it, tied to it by nothing but the repeated English. But the suggestions ARE
 * the gaps in the table -- that is where they come from -- so each one is now
 * drawn inside the requirement it answers, and a row is a whole decision:
 * what they asked for, where your resume speaks to it, what the change would
 * be, and the button that takes it.
 *
 * Three things follow from that and are worth keeping:
 *
 * **Status became grouping, not a column.** A third column of marks made the
 * reader scan it to find the rows that needed them. Grouped, the ones that
 * need something are simply at the top, and `in_resume` collapses to a line.
 * There is still no score, no percentage and no verdict on the person: the
 * group names say what the document contains.
 *
 * **Every rewrite is open.** This card used to expand only the first one the
 * document could still take, on the theory that five open diffs in a row is a
 * wall. In use it was worse: the one thing on a row that does any work sat
 * behind a click, and comparing two suggestions meant opening both and then
 * remembering the first. The diff IS the suggestion -- the line above it is a
 * label for it -- so collapsing it hides the decision.
 *
 * **It stands alone while the suggestions are still coming.** The two tool
 * calls land seconds apart, so this renders with `list` null first and fills
 * in. Nothing here may assume an action exists.
 */
export default function TailorReview({
  map,
  list,
  currentSource,
  actions,
}: {
  map: TailorRequirementMap;
  list: TailorActionList | null;
  currentSource: string;
  actions?: TailorCardActions;
}) {
  const t = useTranslations("editor");
  const groups = useMemo(() => buildTailorReview(map, list), [map, list]);

  return (
    <div className="mt-2 pl-8">
      <p className="text-xs text-muted-foreground">
        {t("reqSummaryOpen", { total: map.total, open: openRequirementCount(map) })}
      </p>
      <div className="mt-3 flex flex-col gap-[18px]">
        {groups.map((group) => (
          <Group
            key={group.key}
            groupKey={group.key}
            items={group.items}
            currentSource={currentSource}
            actions={actions}
          />
        ))}
      </div>
    </div>
  );
}

function Group({
  groupKey,
  items,
  currentSource,
  actions,
}: {
  groupKey: ReviewGroupKey;
  items: TailorReviewItem[];
  currentSource: string;
  actions?: TailorCardActions;
}) {
  const t = useTranslations("editor");
  // Only the settled group hides its contents. Everything above it is the
  // reason the card exists.
  const collapsible = groupKey === "in_resume";
  const [open, setOpen] = useState(false);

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

  const heading = (
    <div className="flex items-center gap-2.5">
      {/* The serif face and the hairline out to the margin are the only new
          chrome in this card: everything inside a group is the product's
          existing type and spacing. A filled badge or a coloured pill here
          would turn a working list into a report card. */}
      <span className="whitespace-nowrap font-display text-[13px] leading-none tracking-[0.06em] text-foreground">
        {label}
      </span>
      <span className="h-px flex-1 bg-rule" />
      <span className="font-display text-[13px] leading-none tabular-nums text-muted-foreground">
        {items.length}
      </span>
      {collapsible ? (
        <ChevronDown
          className={cn(
            "size-3 shrink-0 text-muted-foreground transition-transform",
            !open && "-rotate-90",
          )}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );

  if (collapsible) {
    return (
      <div>
        <button
          type="button"
          className="w-full cursor-pointer text-left"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {heading}
          {/* Closed, the group still says what is in it -- a count alone
              makes the reader open it to find out whether the thing they
              are looking for is already handled. */}
          {open ? null : (
            // Two lines at most. These are the posting's own sentences, not
            // labels -- "Currently pursuing a Bachelor's or Master's degree
            // in CS or related field" is one of them -- so an unclamped list
            // of three is as tall as simply expanding the group, which
            // defeats collapsing it.
            <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
              {items.map((item) => item.heading).join(t("reqListSep"))}
            </p>
          )}
        </button>
        {open ? (
          <div className="mt-2.5 flex flex-col gap-3.5">
            {items.map((item) => (
              <Item
                key={item.key}
                item={item}
                currentSource={currentSource}
                actions={actions}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      {heading}
      <div className="mt-2.5 flex flex-col gap-3.5">
        {items.map((item) => (
          <Item
            key={item.key}
            item={item}
            currentSource={currentSource}
            actions={actions}
          />
        ))}
      </div>
    </div>
  );
}

function Item({
  item,
  currentSource,
  actions,
}: {
  item: TailorReviewItem;
  currentSource: string;
  actions?: TailorCardActions;
}) {
  const t = useTranslations("editor");
  const requirement = item.requirement;

  // What the resume says about this one, in one line.
  //
  // An `off_resume` row gets the same sentence every time, and the model's
  // own note is dropped for it on purpose: the note it writes for these rows
  // is the framing this status exists to remove ("履歷沒有寫目前可投入的時
  // 程"). The point is that there is nothing missing.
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

  // An unpaired suggestion has no requirement row, so its own subtitle is
  // the only context it carries.
  const where = requirement === null ? item.actions[0]?.where : null;

  return (
    <div>
      <p className="text-[13px] leading-[1.75] text-foreground">{item.heading}</p>
      <div className="mt-1 border-l-2 border-rule pl-3">
        <p className="text-xs leading-[1.7] text-muted-foreground">
          {where ? `${where}${t("reqEvidenceSep")}` : null}
          {requirement === null ? (item.actions[0]?.why ?? null) : evidence}
        </p>
        {actions
          ? item.actions.map((action) => (
              <Asks key={action.id} action={action} actions={actions} />
            ))
          : null}
      </div>
      {actions
        ? item.actions.map((action) => (
            <Rewrite
              key={action.id}
              action={action}
              currentSource={currentSource}
              actions={actions}
            />
          ))
        : null}
    </div>
  );
}

/**
 * The canned replies for one suggestion, inside the evidence rule because
 * they answer the sentence above them.
 *
 * Nothing at all for a rewrite that carries none, which is most of them: an
 * apply button is already a way to answer. The agent fallback is offered only
 * where there is no rewrite either, so a row is never left with no way in.
 */
function Asks({ action, actions }: { action: TailorAction; actions: TailorCardActions }) {
  const t = useTranslations("editor");
  const ways = tailorAffordances(action);
  const quote = (
    <QuoteQuestionButton
      label={t("actionQuoteQuestion")}
      disabled={actions.disabled}
      onClick={() => actions.onQuote(action)}
    />
  );
  // A plain rewrite with no question attached: the apply button below is the
  // whole answer, and a quote button beside it would invite the reader to go
  // and discuss a change they can simply take.
  if (ways.asks.length === 0 && !ways.quote) return null;
  if (ways.agent) {
    // Nothing to apply and no reply to tap -- including the card whose asks
    // were all templates and got dropped on the way out, which is the one that
    // used to be left with the agent as its only door.
    return (
      <div className="mt-1.5 flex flex-wrap items-start gap-1">
        {quote}
        <AskAgentButton
          label={t("actionAskAgent")}
          disabled={actions.disabled}
          onClick={() => actions.onAsk(action)}
        />
      </div>
    );
  }
  return (
    <div className="mt-1.5 flex flex-col items-start gap-1">
      {ways.asks.map((ask) => (
        <AskButton
          key={ask}
          text={ask}
          disabled={actions.disabled}
          onClick={() => actions.onSend(ask, action)}
        />
      ))}
      {/* The answer none of the canned ones is. Last, and quiet: it is the way
          out for the person the guesses did not fit. */}
      {quote}
    </div>
  );
}

/** One suggestion's diff and its button, on the item's own left margin. */
function Rewrite({
  action,
  currentSource,
  actions,
}: {
  action: TailorAction;
  currentSource: string;
  actions: TailorCardActions;
}) {
  const t = useTranslations("editor");
  if (action.before === null || action.after === null) return null;
  const lines = lineDiff(action.before, action.after);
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
    return control ? <div className="mt-1.5 flex">{control}</div> : null;
  }
  return (
    <div className="mt-1">
      {/* `actionAlign="start"` is the whole reason that prop exists: an
          indented item is narrow, and a button pinned to the far edge of it
          leaves a dead gap with the counts stranded on the other side. */}
      <EditDiff lines={lines} action={control} defaultOpen actionAlign="start" />
      {applyState(currentSource, action.before, action.after) === "ambiguous" ||
      applyState(currentSource, action.before, action.after) === "missing" ? (
        <p className="mt-1 text-[11px] text-muted-foreground">{t("actionSourceMoved")}</p>
      ) : null}
    </div>
  );
}
