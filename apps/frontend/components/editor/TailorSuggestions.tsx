"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import EditDiff from "@/components/editor/EditDiff";
import { lineDiff } from "@/lib/edit-diff";
import { applyAction, applyState, type TailorAction, type TailorActionList } from "@/lib/tailor-actions";

/**
 * What the agent would change, each with a before/after preview and a button
 * that applies it.
 *
 * The button does the edit **in the browser**: one search and replace on the
 * draft, through the same source writer the edit card's 重新套用 already uses.
 * No model call, nothing to pay for, no waiting -- which is the whole reason
 * the tool is made to supply an exact `before` rather than a description.
 *
 * Whether a suggestion can still be applied is recomputed from the live
 * source on every render, never read from the chat row: the row is immutable
 * JSON written when the model proposed the change, so after one apply, one
 * typed turn or one hand edit its own `appliable` flag is about a document
 * that no longer exists. `applyState` is that recomputation, and the reason
 * an applied suggestion still reads as applied after a reload with no new
 * column anywhere.
 */
export type TailorCardActions = {
  /** A write is refused right now: a run owns the source, or a turn is live. */
  disabled: boolean;
  /** Takes the whole next document, like `onRestoreEdit`. */
  onApply: (next: string) => void;
  /** Hand the suggestion to the agent instead, quoting it in full. */
  onAsk: (action: TailorAction) => void;
  /** Send one of the person's own canned replies as an ordinary turn. */
  onSend: (text: string) => void;
};

function SuggestionRow({
  action,
  currentSource,
  actions,
}: {
  action: TailorAction;
  currentSource: string;
  actions: TailorCardActions;
}) {
  const t = useTranslations("editor");

  // The canned replies, where the model gave any. They are the person's own
  // words in their own language, so they send as an ordinary turn and read as
  // one in the transcript -- no hidden prompt.
  // A canned reply is a whole sentence in the person's own language, not a
  // label: "我在課堂或專案中用過 ChatGPT / Copilot 等工具" is wider than a
  // 390px phone at any font size this card uses. The Button base is
  // `whitespace-nowrap shrink-0`, so left alone it cannot wrap and cannot
  // shrink, and the row runs off the side of the card -- twMerge is what lets
  // these three override the base. Height goes to auto with a floor, because a
  // fixed `h-6` would clip the second line rather than grow for it.
  const askButtons = action.asks.map((ask) => (
    <Button
      key={ask}
      type="button"
      size="sm"
      variant="outline"
      className="h-auto min-h-6 max-w-full shrink justify-start whitespace-normal px-2 py-1 text-left text-[11px] leading-snug"
      disabled={actions.disabled}
      onClick={() => actions.onSend(ask)}
    >
      {ask}
    </Button>
  ));

  const askAgentButton = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-6 px-2 text-[11px]"
      disabled={actions.disabled}
      onClick={() => actions.onAsk(action)}
    >
      {t("actionAskAgent")}
    </Button>
  );

  // An OPEN suggestion: nothing to apply, because the resume had nothing to
  // rewrite or the answer is the person's to give. This is what lets the list
  // answer a gap in the requirement table at all -- a gap is exactly the case
  // with no `before` to copy. The canned replies are the way in; with none,
  // the agent is.
  if (action.kind === "open" || action.before === null || action.after === null) {
    return (
      <div className="rounded-md border border-rule px-3 py-2">
        <p className="text-xs font-medium text-foreground">{action.title}</p>
        {action.where || action.requirement ? (
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {[action.where, action.requirement].filter(Boolean).join("\u3000")}
          </p>
        ) : null}
        {action.why ? (
          <p className="mt-1 text-[11px] text-muted-foreground">{action.why}</p>
        ) : null}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {askButtons.length > 0 ? askButtons : askAgentButton}
        </div>
      </div>
    );
  }

  const state = applyState(currentSource, action.before, action.after);
  const lines = lineDiff(action.before, action.after);

  // Applying is offered only for a span found exactly once in the document as
  // it stands. Every other state gets the agent instead -- and `onAsk` has to
  // quote the suggestion in full, because a tool row is never replayed to the
  // model, so it has no memory of having proposed this.
  const button =
    state === "appliable" ? (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-6 px-2 text-[11px]"
        data-testid={`tailor-apply-${action.id}`}
        disabled={actions.disabled}
        onClick={() => {
          const next = applyAction(currentSource, action.before!, action.after!);
          if (next !== null) actions.onApply(next);
        }}
      >
        {t("actionApply")}
      </Button>
    ) : state === "applied" ? (
      <span className="text-[11px] text-success">{t("actionApplied")}</span>
    ) : state === "noop" ? null : (
      askAgentButton
    );

  return (
    <div className="rounded-md border border-rule px-3 py-2">
      <p className="text-xs font-medium text-foreground">{action.title}</p>
      {action.where || action.requirement ? (
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {[action.where, action.requirement].filter(Boolean).join("\u3000")}
        </p>
      ) : null}
      {action.why ? (
        <p className="mt-1 text-[11px] text-muted-foreground">{action.why}</p>
      ) : null}
      {/* The same diff component the edit card uses, so an applied
          suggestion and an agent edit look the same in the transcript. */}
      {lines.length > 0 ? (
        <div className="mt-1.5">
          {/* Open from the start when the suggestion is a concrete rewrite this
              document can still take. The diff IS the suggestion in that case,
              and asking for a tap before showing it makes the reader open every
              card to find out which ones are worth reading. Left closed once it
              is applied, moved or ambiguous: there the decision is made or is
              not the reader's to make, and six expanded diffs on a phone is a
              wall. */}
          <EditDiff lines={lines} action={button} defaultOpen={state === "appliable"} />
        </div>
      ) : button ? (
        <div className="mt-1.5 flex">
          <div className="ml-auto">{button}</div>
        </div>
      ) : null}
      {state === "ambiguous" || state === "missing" ? (
        <p className="mt-1 text-[11px] text-muted-foreground">{t("actionSourceMoved")}</p>
      ) : null}
      {/* Canned replies ride along on a rewrite too when the model supplied
          them -- rare, and harmless: they are extra ways to answer, not a
          replacement for the apply button. */}
      {askButtons.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">{askButtons}</div>
      ) : null}
    </div>
  );
}

export default function TailorSuggestions({
  list,
  currentSource,
  actions,
}: {
  list: TailorActionList;
  currentSource: string;
  actions?: TailorCardActions;
}) {
  const t = useTranslations("editor");
  if (!actions) return null;
  return (
    <div className="mt-2 pl-8">
      <p className="text-xs text-muted-foreground">{t("actionSummary", { count: list.total })}</p>
      <div className="mt-2 flex flex-col gap-2">
        {list.items.map((action) => (
          <SuggestionRow
            key={action.id}
            action={action}
            currentSource={currentSource}
            actions={actions}
          />
        ))}
      </div>
    </div>
  );
}
