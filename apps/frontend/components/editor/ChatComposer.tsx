"use client";

import {
  DragEvent,
  FormEvent,
  KeyboardEvent,
  ReactNode,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Paperclip, Send, TextQuote, X } from "lucide-react";
import ModelPicker, { type ModelPickerLabels } from "@/components/editor/ModelPicker";
import { Textarea } from "@/components/ui/textarea";
import type { ModelTable } from "@/lib/api";
import type { ChatReference } from "@/lib/chat-reference";
import {
  commandTerm,
  filterCommands,
  moveCommandIndex,
  type ChatCommand,
} from "@/lib/chat-commands";
import { UPLOAD_ACCEPT_ATTRIBUTE, validateFile } from "@/lib/upload-intake";

/**
 * The thing you type a turn into: textarea, attachment, reference chips, the `/` menu
 * and the send button.
 *
 * It lives apart from `EditorChatPanel` because there are now two places to type the
 * same turn -- the chat tab, and the box that floats over the preview once the left
 * panel is collapsed. Both get the whole control, including the IME handling, which is
 * the part that would have rotted first in a second copy: in zh-TW an Enter can be
 * confirming a candidate rather than sending, and that costs four refs and a 50ms
 * window to get right (see `onKeyDown`).
 *
 * It owns nothing about the conversation. The draft, the attachment and the references
 * belong to the caller, so the two mounts share one draft and switching between them
 * loses nothing half-typed.
 */

export type ModelPanelProps = {
  table: ModelTable | null;
  labels: ModelPickerLabels;
  onSelect: (model: string) => void;
  footer?: React.ReactNode;
};

export type ChatComposerHandle = {
  /**
   * Fill the box and hand the caret over, caret at the end. Deliberately does not
   * submit: the user reads it, edits it, and sends it themselves. The openers above
   * the thread come through here, as the `/` menu does inside.
   */
  fill: (prompt: string) => void;
};

type Props = {
  draft: string;
  onDraftChange: (value: string) => void;
  attachment: File | null;
  onAttachmentChange: (file: File | null) => void;
  /**
   * The parts of the preview this turn points at, newest last. Each is a chip over the
   * textarea; sending folds them into the message itself (see `lib/chat-reference`).
   */
  references?: ChatReference[];
  onRemoveReference?: (id: string) => void;
  /**
   * "Page 3" for a chip, or what a chip with no page is instead. A function
   * because neither is known until it is drawn.
   */
  referenceLabel?: (page: number | null) => string;
  referenceRemoveLabel?: string;
  onSubmit: (event: FormEvent) => void;
  sending: boolean;
  placeholder: string;
  /**
   * Why the composer is closed for a reason other than a turn in flight -- today, an
   * import still writing this resume. Rendered in place of the placeholder, so the
   * person reads a reason instead of meeting a control that does nothing.
   */
  composerBlockedReason?: string | null;
  sendLabel: string;
  ariaLabel: string;
  attachLabel: string;
  attachRemoveLabel: string;
  attachHint: string;
  attachBadType: string;
  attachTooLarge: string;
  /** The `/` menu. Absent or empty leaves the composer plain. */
  commands?: ChatCommand[];
  commandsTitle?: string;
  /** Marks a command whose prompt stops mid-sentence and waits for the user. */
  commandsNeedsInput?: string;
  /** Bumped by the caller to put the caret in the box. */
  focusKey?: number;
  /** Which model the next turn runs on. Absent leaves the composer without a picker. */
  models?: ModelPanelProps;
  /** Drawn inside the form, above the `/` menu -- the chat tab puts its usage meter
   *  here. The floating box leaves it out: it is reference, not a control. */
  header?: ReactNode;
  /**
   * "panel" is the full-width control at the foot of the chat tab. "floating" is the
   * one that hovers over the preview: same control, narrower, and raised onto its own
   * surface so it reads as sitting above the page rather than in it.
   */
  variant?: "panel" | "floating";
};

const ChatComposer = forwardRef<ChatComposerHandle, Props>(function ChatComposer(
  {
    draft,
    onDraftChange,
    attachment,
    onAttachmentChange,
    references,
    onRemoveReference,
    referenceLabel,
    referenceRemoveLabel,
    onSubmit,
    sending,
    placeholder,
    composerBlockedReason,
    sendLabel,
    ariaLabel,
    attachLabel,
    attachRemoveLabel,
    attachHint,
    attachBadType,
    attachTooLarge,
    commands,
    commandsTitle,
    commandsNeedsInput,
    focusKey,
    models,
    header,
    variant = "panel",
  },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const commandListRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const confirmEnterRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  // Where the keyboard is in the `/` menu, tagged with the term it was moved
  // in. Carrying the term means a new term resets the selection while
  // rendering, instead of in an effect that would render twice to fix it.
  const [commandCursor, setCommandCursor] = useState({ term: "", index: 0 });
  // The term Escape shut the menu on. Without it the menu springs straight
  // back up on the next keypress, which is not what Escape means.
  const [dismissedTerm, setDismissedTerm] = useState<string | null>(null);

  // The `/` menu. A null term is ordinary prose and the shut state; the list
  // is short enough that filtering it on every keystroke costs nothing.
  const commandList = commands ?? [];
  const commandSearch = commandList.length > 0 && !sending ? commandTerm(draft) : null;
  const commandMatches =
    commandSearch === null || commandSearch === dismissedTerm
      ? []
      : filterCommands(commandList, commandSearch);
  const commandsOpen = commandMatches.length > 0;
  const commandIndex = commandCursor.term === commandSearch ? commandCursor.index : 0;
  // Clamped rather than trusted: the list shrinks as the term gets longer.
  const activeCommand = commandsOpen
    ? commandMatches[Math.min(commandIndex, commandMatches.length - 1)]
    : null;

  // Keeps the keyboard selection in view when the list outgrows its box.
  useEffect(() => {
    commandListRef.current
      ?.querySelector<HTMLElement>('[data-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [activeCommand?.key]);

  // The caller raises this when it has just put the chat in front of the
  // reader and the next thing they want is the keyboard.
  useEffect(() => {
    if (!focusKey) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    // Programmatic focus on a textarea the reader has never typed in leaves the
    // caret at offset 0, so a draft already in it would be typed in front of.
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, [focusKey]);

  function fillComposer(prompt: string) {
    onDraftChange(prompt);
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    const end = prompt.length;
    textarea.setSelectionRange(end, end);
  }

  useImperativeHandle(ref, () => ({ fill: fillComposer }));

  function acceptFile(file: File | undefined) {
    if (!file) return;
    // The same gate the /upload page uses, so the two doors into the app
    // never disagree about which file types are accepted.
    const result = validateFile(file);
    if (!result.ok) {
      setAttachError(result.reason === "tooLarge" ? attachTooLarge : attachBadType);
      return;
    }
    setAttachError(null);
    onAttachmentChange(file);
  }

  function onCompositionStart() {
    composingRef.current = true;
  }

  function onCompositionEnd() {
    composingRef.current = false;
    confirmEnterRef.current = true;
    window.setTimeout(() => {
      confirmEnterRef.current = false;
    }, 50);
  }

  // Closed, not busy: `sending` already covers "a turn is running". This is
  // something outside the composer holding the door, and it carries its own
  // sentence (see `composerBlockedReason`).
  const composerBlocked = Boolean(composerBlockedReason);

  function canSend() {
    // A reference on its own is a message: `formatReferencedUserMessage` gives it the
    // sentence ("take a look at this") that the person did not type.
    const hasReference = (references?.length ?? 0) > 0;
    return Boolean(draft.trim() || attachment || hasReference) && !sending && !composerBlocked;
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // While the `/` menu is up it owns the arrows, Tab, Escape and Enter --
    // Enter above all, or picking a command would send it in the same stroke.
    if (commandsOpen) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const delta = event.key === "ArrowDown" ? 1 : -1;
        selectCommand(moveCommandIndex(commandIndex, commandMatches.length, delta));
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissedTerm(commandSearch);
        return;
      }
      if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
        // An IME candidate list is driven by Enter too. It gets there first.
        if (composingRef.current || event.nativeEvent.isComposing) return;
        event.preventDefault();
        if (activeCommand) pickCommand(activeCommand);
        return;
      }
    }
    if (event.key !== "Enter" || event.shiftKey) return;
    const ime =
      composingRef.current ||
      confirmEnterRef.current ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.nativeEvent.keyCode === 229;
    if (ime) return;
    event.preventDefault();
    if (canSend()) {
      event.currentTarget.form?.requestSubmit();
    }
  }

  function onDragOver(event: DragEvent) {
    event.preventDefault();
    setDragging(true);
  }

  function onDragLeave() {
    setDragging(false);
  }

  function pickCommand(command: ChatCommand) {
    setDismissedTerm(null);
    fillComposer(command.prompt);
  }

  function selectCommand(index: number) {
    if (commandSearch === null) return;
    setCommandCursor({ term: commandSearch, index });
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    acceptFile(event.dataTransfer.files[0]);
  }

  return (
    <form
      className="chat-composer"
      data-variant={variant}
      onSubmit={onSubmit}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {header}
      {commandsOpen ? (
        <div className="chat-command-menu">
          {commandsTitle ? <p className="chat-command-menu-title">{commandsTitle}</p> : null}
          <div
            ref={commandListRef}
            id="chat-command-menu"
            role="listbox"
            aria-label={commandsTitle ?? ariaLabel}
            className="chat-command-list"
          >
            {commandMatches.map((command, index) => {
              const selected = command.key === activeCommand?.key;
              return (
                <button
                  key={command.key}
                  type="button"
                  id={`chat-command-${command.key}`}
                  role="option"
                  aria-selected={selected}
                  data-selected={selected ? "true" : undefined}
                  data-testid={`chat-command-${command.key}`}
                  className="chat-command-item"
                  // Mousedown would blur the composer before the click lands
                  // and take the caret with it. The click still fires.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => selectCommand(index)}
                  onClick={() => pickCommand(command)}
                >
                  <span className="chat-command-slug">/{command.key}</span>
                  <span className="chat-command-text">
                    <span className="chat-command-label">{command.label}</span>
                    <span className="chat-command-description">{command.description}</span>
                  </span>
                  {command.needsInput && commandsNeedsInput ? (
                    <span className="chat-command-badge">{commandsNeedsInput}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      <div className="chat-composer-field" data-dragging={dragging ? "true" : undefined}>
        {references && references.length > 0 ? (
          <div className="chat-reference-chips">
            {references.map((reference) => (
              <div key={reference.id} className="chat-composer-chip chat-reference-chip">
                <TextQuote className="size-3.5 shrink-0" aria-hidden="true" />
                {referenceLabel ? (
                  <span className="chat-reference-page">{referenceLabel(reference.page)}</span>
                ) : null}
                <span className="chat-reference-text">{reference.text}</span>
                {onRemoveReference ? (
                  <button
                    type="button"
                    className="chat-composer-chip-remove"
                    aria-label={referenceRemoveLabel}
                    title={referenceRemoveLabel}
                    onClick={() => onRemoveReference(reference.id)}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
        {attachment ? (
          <div className="chat-composer-chip">
            <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{attachment.name}</span>
            <button
              type="button"
              className="chat-composer-chip-remove"
              aria-label={attachRemoveLabel}
              onClick={() => onAttachmentChange(null)}
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        {attachError ? <p className="chat-composer-error">{attachError}</p> : null}
        <Textarea
          ref={textareaRef}
          value={draft}
          onChange={(event) => {
            const value = event.target.value;
            // An Escape applies to the term it was pressed on. Typing out of
            // command mode altogether retires it, so coming back to the same
            // term later opens the menu again.
            if (dismissedTerm !== null && commandTerm(value) === null) {
              setDismissedTerm(null);
            }
            onDraftChange(value);
          }}
          onCompositionStart={onCompositionStart}
          onCompositionEnd={onCompositionEnd}
          onKeyDown={onKeyDown}
          onPaste={(event) => {
            const file = event.clipboardData.files[0];
            if (file) {
              event.preventDefault();
              acceptFile(file);
            }
          }}
          placeholder={composerBlockedReason || placeholder}
          disabled={sending || composerBlocked}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={commandsOpen}
          aria-controls={commandsOpen ? "chat-command-menu" : undefined}
          aria-activedescendant={activeCommand ? `chat-command-${activeCommand.key}` : undefined}
          className="max-h-[140px] min-h-[2.5rem] resize-none border-0 bg-transparent px-2 py-2 text-base shadow-none focus-visible:border-0 focus-visible:ring-0 md:text-sm"
          rows={1}
        />
        <div className="chat-composer-row">
          {models ? (
            <ModelPicker
              table={models.table}
              labels={models.labels}
              disabled={sending}
              onSelect={models.onSelect}
              footer={models.footer}
            />
          ) : null}
          <button
            type="button"
            className="chat-composer-tool"
            disabled={sending || composerBlocked}
            aria-label={attachLabel}
            title={`${attachLabel} · ${attachHint}`}
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip className="size-[1.15rem]" aria-hidden="true" />
          </button>
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            accept={UPLOAD_ACCEPT_ATTRIBUTE}
            disabled={sending || composerBlocked}
            onChange={(event) => {
              acceptFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button
            type="submit"
            className="chat-composer-send"
            disabled={!canSend()}
            aria-label={sendLabel}
            title={sendLabel}
          >
            <Send className="size-[1.15rem]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </form>
  );
});

export default ChatComposer;
