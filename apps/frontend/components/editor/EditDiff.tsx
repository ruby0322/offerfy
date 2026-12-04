"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DiffLine } from "@/lib/edit-diff";

type Props = {
  lines: DiffLine[];
  action?: ReactNode;
  /**
   * Whether the diff starts expanded. Seeds the initial state only -- once the
   * reader has collapsed a diff, a re-render that changes the suggestion's
   * applicability must not reopen it under them. Default closed, which is what
   * an agent's own edit card wants: there the diff is a receipt for something
   * already done, and the transcript stays readable.
   */
  defaultOpen?: boolean;
  /**
   * Which end of the bar the action sits at.
   *
   * `end` is the transcript's edit card, where the bar is the full width of
   * the card and the button is the only thing on the right. `start` is the
   * requirement review, where the bar is one line of an indented item and a
   * button pinned to the far edge leaves a dead gap -- there, open/close,
   * how much changed, and whether to take it are the same decision and read
   * better as one run of text.
   */
  actionAlign?: "start" | "end";
};

export default function EditDiff({
  lines,
  action,
  defaultOpen = false,
  actionAlign = "end",
}: Props) {
  const t = useTranslations("editor");
  const [open, setOpen] = useState(defaultOpen);
  if (lines.length === 0) return null;
  const added = lines.filter((line) => line.op === "add").length;
  const removed = lines.filter((line) => line.op === "del").length;
  return (
    <div className="chat-diff-wrap mt-1" data-open={open ? "true" : "false"} role="region" aria-label="diff">
      <div className="chat-diff-bar">
        <button
          type="button"
          data-testid="tool-edit-diff-toggle"
          aria-expanded={open}
          aria-label={open ? t("toolEditDiffCollapse") : t("toolEditDiffExpand")}
          className="tool-edit-action inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronDown
            className={cn("size-3 transition-transform", !open && "-rotate-90")}
            aria-hidden="true"
          />
          <span className="flex items-center gap-1.5 tabular-nums" data-testid="tool-edit-diff-stats">
            {added > 0 ? (
              <span className="text-success">+{added}</span>
            ) : null}
            {removed > 0 ? (
              <span className="text-destructive">-{removed}</span>
            ) : null}
          </span>
        </button>
        {action ? (
          <div className={cn(actionAlign === "end" && "ml-auto")}>{action}</div>
        ) : null}
      </div>
      {open ? (
        <div className="chat-diff">
          {lines.map((line, index) => (
            <div
              key={`${line.op}-${index}`}
              className={cn("chat-diff-line", line.op === "add" ? "chat-diff-add" : "chat-diff-del")}
            >
              <span className="chat-diff-gutter" aria-hidden="true">
                {line.op === "add" ? "+" : "-"}
              </span>
              <span className="chat-diff-text">{line.text.length > 0 ? line.text : " "}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
