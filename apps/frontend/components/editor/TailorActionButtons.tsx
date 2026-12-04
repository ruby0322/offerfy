"use client";

import type { ReactNode } from "react";
import { Check, CornerDownLeft, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  applyAction,
  applyState,
  type TailorAction,
  type TailorCardActions,
} from "@/lib/tailor-actions";

/**
 * The three things a suggestion offers, drawn the same way everywhere.
 *
 * They used to be `variant="outline"` -- a border, a shadow and a filled
 * background on every one. Inside the old card that was survivable, because
 * each suggestion already sat in its own bordered box and the button was one
 * more box among boxes. The requirement review has no boxes: it is indented
 * text on a quiet rule, and against that an outline button is the loudest
 * thing on the card. Four collapsed rewrites in a row became four identical
 * rectangles marching down the right margin.
 *
 * So the weight comes off, and what is left to tell an action from prose is
 * ink: the apply label is the only non-grey thing on a diff bar, and a canned
 * reply gets a soft fill rather than an outline. Shared with
 * `TailorSuggestions` so a suggestion that arrives without a table looks the
 * same as one inside it.
 */

/**
 * One of the person's own canned replies.
 *
 * It is a whole sentence in their language, not a label -- "我在課堂或專案中
 * 用過 ChatGPT / Copilot 等工具" is wider than a 390px phone at any size this
 * card uses -- and pressing it sends that sentence as an ordinary turn. Hence
 * the ↵: a box around a sentence reads as a text field or as body copy, and
 * the glyph is what says this one is yours to send.
 *
 * The Button base is `whitespace-nowrap shrink-0 items-center`, so all three
 * are overridden here; twMerge is what lets a className win over the base.
 * Height goes to auto with a floor, because a fixed `h-6` would clip the
 * second line rather than grow for it.
 */
export function AskButton({
  text,
  disabled,
  onClick,
}: {
  text: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-auto min-h-6 max-w-full shrink items-start justify-start gap-1.5 whitespace-normal bg-paper px-2 py-1 text-left text-[11px] font-medium leading-snug"
      disabled={disabled}
      onClick={onClick}
    >
      <CornerDownLeft className="mt-[3px] size-3 text-muted-foreground" aria-hidden="true" />
      <span>{text}</span>
    </Button>
  );
}

/**
 * Answer in your own words, with the question carried into the composer.
 *
 * The canned replies cover the answers that can be guessed; this covers the one
 * that cannot. It is what the model used to reach for by writing a placeholder
 * ask like `「我主要用過哪些工具（請告訴我）」` -- which tapping would have SENT,
 * asking the model its own question in the reader's name. The affordance belongs
 * in the UI, not in the data: this one quotes the question and hands the reader a
 * cursor, so the turn they send is theirs and the model still knows what it is
 * about.
 *
 * Sends nothing by itself, so it is safe to tap and safe to leave -- which is why
 * it is not styled like the replies beside it.
 */
export function QuoteQuestionButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-auto min-h-6 shrink items-start justify-start gap-1.5 whitespace-normal px-2 py-1 text-left text-[11px] leading-snug text-muted-foreground"
      data-testid="tailor-quote-question"
      disabled={disabled}
      onClick={onClick}
    >
      <Pencil className="mt-[3px] size-3" aria-hidden="true" />
      <span>{label}</span>
    </Button>
  );
}

/** Take this rewrite. The one thing on a diff bar that is not grey. */
export function ApplyButton({
  label,
  disabled,
  onClick,
  testId,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-6 gap-1 px-1.5 text-[11px] text-foreground"
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
    >
      <Check className="size-3" aria-hidden="true" />
      {label}
    </Button>
  );
}

/** Already taken. Sits where the apply button was, so the row does not jump. */
export function AppliedMark({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-medium text-success">
      <Check className="size-3" aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * The fallback: hand the suggestion to the agent.
 *
 * Deliberately the quietest of the three. It is what is offered when there is
 * nothing to apply and no canned reply to tap, so it should not outweigh the
 * rows that do have a decision in them.
 */
export function AskAgentButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground"
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </Button>
  );
}

/**
 * Whichever of the three a rewrite earns right now, recomputed from the live
 * source rather than read off the chat row.
 *
 * The row is immutable JSON written when the model proposed the change, so
 * after one apply, one typed turn or one hand edit its own `appliable` flag
 * is about a document that no longer exists. Shared by both renderers so a
 * suggestion inside the requirement review and the same suggestion in a
 * standalone list never disagree about whether it can still be taken.
 *
 * Null when there is nothing to offer -- a no-op change -- so the caller can
 * leave the bar bare rather than draw an empty slot.
 */
export function ApplyControl({
  action,
  currentSource,
  actions,
  applyLabel,
  appliedLabel,
  askAgentLabel,
}: {
  action: TailorAction;
  currentSource: string;
  actions: TailorCardActions;
  applyLabel: string;
  appliedLabel: string;
  askAgentLabel: string;
}): ReactNode {
  if (action.before === null || action.after === null) return null;
  const state = applyState(currentSource, action.before, action.after);
  if (state === "noop") return null;
  if (state === "applied") return <AppliedMark label={appliedLabel} />;
  if (state === "appliable") {
    return (
      <ApplyButton
        label={applyLabel}
        testId={`tailor-apply-${action.id}`}
        disabled={actions.disabled}
        onClick={() => {
          const next = applyAction(currentSource, action.before!, action.after!);
          if (next !== null) actions.onApply(next, action);
        }}
      />
    );
  }
  // Moved or ambiguous: the span this change was written against is not
  // there to replace any more, so the agent is the only honest way forward.
  return (
    <AskAgentButton
      label={askAgentLabel}
      disabled={actions.disabled}
      onClick={() => actions.onAsk(action)}
    />
  );
}
