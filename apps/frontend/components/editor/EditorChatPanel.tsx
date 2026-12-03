"use client";

import { DragEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { ArrowDown, Paperclip, Send, TextQuote, X } from "lucide-react";
import ChatMessageCard, { type FamilyCardActions } from "@/components/editor/ChatMessageCard";
import type { TailorCardActions } from "@/components/editor/TailorSuggestions";
import ImportProgressCard from "@/components/editor/ImportProgressCard";
import TailorRunCard from "@/components/editor/TailorRunCard";
import LoadingMessage from "@/components/editor/LoadingMessage";
import ModelPicker, { type ModelPickerLabels } from "@/components/editor/ModelPicker";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import UsageLimitCard from "@/components/editor/UsageLimitCard";
import UsageMeter from "@/components/UsageMeter";
import type { ChatMessage, ModelTable, Usage, UsageRefusal } from "@/lib/api";
import type { ChatReference } from "@/lib/chat-reference";
import type { ImportView } from "@/lib/import-progress";
import type { TailorRunView } from "@/lib/tailor-run";
import {
  commandTerm,
  filterCommands,
  moveCommandIndex,
  type ChatCommand,
} from "@/lib/chat-commands";
import { UPLOAD_ACCEPT_ATTRIBUTE, validateFile } from "@/lib/upload-intake";

// How far from the bottom counts as "the reader has scrolled away". Bigger
// than the 120px the streaming follow uses, so a jump button does not blink in
// and out while text flushes.
const SCROLLED_UP_PX = 160;

const messageVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 20,
    scale: 0.95,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.3,
      ease: "easeOut",
    },
  },
  exit: {
    opacity: 0,
    y: -10,
    transition: {
      duration: 0.2,
    },
  },
};

export type ChatSuggestion = {
  key: string;
  label: string;
  prompt: string;
};

export type { ChatCommand };

type Props = {
  messages: ChatMessage[];
  /** Draws the "older messages are not sent" marker above this message id. */
  contextCutMessageId?: string | null;
  contextCutTitle?: string;
  contextCutDetail?: string;
  contextCutJumpLabel?: string;
  scrollToLatestLabel?: string;
  streamingText?: string | null;
  reasoningText?: string | null;
  thinkingLabel?: string;
  /**
   * True once the running turn has produced something other than thinking --
   * a tool call or a word of the answer. Used to tell "we are still waiting"
   * apart from "this step is under way and the model is not narrating it",
   * which are the same three bouncing dots otherwise. See `workingLabel`.
   */
  turnProgressed?: boolean;
  workingLabel?: string;
  noReasoningLabel?: string;
  draft: string;
  onDraftChange: (value: string) => void;
  attachment: File | null;
  onAttachmentChange: (file: File | null) => void;
  /**
   * The parts of the preview this turn points at, newest last. Each is a chip over the
   * composer; sending folds them into the message itself (see `lib/chat-reference`).
   * Absent or empty leaves the composer as it was.
   */
  references?: ChatReference[];
  onRemoveReference?: (id: string) => void;
  /** "Page 3" for a chip. A function because the page is not known until it is drawn. */
  referencePageLabel?: (page: number) => string;
  referenceRemoveLabel?: string;
  onSubmit: (event: FormEvent) => void;
  sending: boolean;
  placeholder: string;
  /**
   * Why the composer is closed for a reason other than a turn in flight --
   * today, an import still writing this resume, where a second turn would put
   * two agents on one document. Rendered in place of the placeholder, so the
   * person reads a reason instead of meeting a control that does nothing.
   * Absent or empty leaves the composer open.
   */
  composerBlockedReason?: string | null;
  sendLabel: string;
  emptyHint: string;
  ariaLabel: string;
  attachLabel: string;
  attachRemoveLabel: string;
  attachHint: string;
  attachBadType: string;
  attachTooLarge: string;
  currentSource?: string;
  onRestoreEdit?: (source: string) => void;
  tailorActions?: TailorCardActions;
  familyActions?: FamilyCardActions;
  suggestions?: ChatSuggestion[];
  /** The `/` menu. Absent or empty leaves the composer plain. The copy for
   *  each command comes from the caller, as every other label here does. */
  commands?: ChatCommand[];
  commandsTitle?: string;
  /** Marks a command whose prompt stops mid-sentence and waits for the user. */
  commandsNeedsInput?: string;
  /** One line under the openers telling a first-time reader that `/` exists. */
  commandsHint?: string;
  /** Bumped by the caller to put the caret in the composer, e.g. when a phone
   *  raises the tool sheet straight into chat. */
  focusKey?: number;
  /** This week's AI allowance, and the refusal when it has run out. Grouped
   *  rather than spread over nine props: the shell owns the copy, as it does
   *  for every other label here. */
  usage?: UsagePanelProps;
  /** Which model the next turn runs on, and how to change it. Absent leaves
   *  the composer without a picker, which is what happens when the catalogue
   *  fetch failed -- the turn still runs, on the server's own resolution. */
  models?: ModelPanelProps;
  /** The running import turn's own card, pinned to the bottom of the thread
   *  so tool messages keep appending above it. Absent once no import has
   *  ever been started for this resume. */
  importView?: ImportView;
  importElapsedSeconds?: number;
  /** How many messages precede the import's progress card -- the end of the
   *  import's own turn. From `lib/import-progress`'s `importCardIndex`.
   *  Absent pins the card last, which is the in-flight case. */
  importCardIndex?: number;
  /** A Retry/Resume click is in flight; the card's button goes inert. */
  importActionPending?: boolean;
  onImportRetry?: () => void;
  onImportResume?: () => void;
  /** The tailor pass's card. Unlike the import's it is pinned to the TOP of
   *  the thread: it stands in for the turn that opens the conversation, which
   *  used to be a canned message sent as the person's own words. Absent once
   *  no pass has ever been started for this resume. */
  tailorRunView?: TailorRunView;
  /** A Run-again click is in flight; the card's button goes inert. */
  tailorRunActionPending?: boolean;
  onTailorRunRetry?: () => void;
};

export type ModelPanelProps = {
  table: ModelTable | null;
  labels: ModelPickerLabels;
  onSelect: (model: string) => void;
  footer?: React.ReactNode;
};

export type UsagePanelProps = {
  usage: Usage | null;
  refusal: UsageRefusal | null;
  onDismissRefusal: () => void;
  labels: {
    meter: string;
    reset: string;
    limitTitle: string;
    offer: string | null;
    limitReset: string;
    signIn: string | null;
    settings: string | null;
    learnMore: string;
    dismiss: string;
  };
};

export default function EditorChatPanel({
  messages,
  contextCutMessageId,
  contextCutTitle,
  contextCutDetail,
  contextCutJumpLabel,
  scrollToLatestLabel,
  streamingText,
  reasoningText,
  thinkingLabel,
  turnProgressed,
  workingLabel,
  noReasoningLabel,
  draft,
  onDraftChange,
  attachment,
  onAttachmentChange,
  references,
  onRemoveReference,
  referencePageLabel,
  referenceRemoveLabel,
  onSubmit,
  sending,
  placeholder,
  composerBlockedReason,
  sendLabel,
  emptyHint,
  ariaLabel,
  attachLabel,
  attachRemoveLabel,
  attachHint,
  attachBadType,
  attachTooLarge,
  currentSource,
  onRestoreEdit,
  tailorActions,
  familyActions,
  suggestions,
  commands,
  commandsTitle,
  commandsNeedsInput,
  commandsHint,
  focusKey,
  usage,
  models,
  importView,
  importElapsedSeconds,
  importCardIndex,
  importActionPending,
  onImportRetry,
  onImportResume,
  tailorRunView,
  tailorRunActionPending,
  onTailorRunRetry,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // The notice at the end of the transcript scrolls this into view. Only one
  // message can match the cut, so a single ref is enough.
  const cutMarkerRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const commandListRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const confirmEnterRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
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

  // Whether to offer the jump back down. Watches the content box as well as
  // the viewport: a turn that appends a long answer moves the bottom away from
  // a reader who has not touched the scrollbar, and no scroll event fires.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () => {
      const fromBottom =
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
      setScrolledUp(fromBottom > SCROLLED_UP_PX);
    };
    update();
    viewport.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    const inner = viewport.firstElementChild;
    if (inner) observer.observe(inner);
    return () => {
      viewport.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const scrollToBottom = () => {
      viewport.scrollTop = viewport.scrollHeight;
    };
    scrollToBottom();
    const inner = viewport.firstElementChild;
    const observer = inner ? new ResizeObserver(scrollToBottom) : null;
    if (inner) observer?.observe(inner);
    const stop = window.setTimeout(() => observer?.disconnect(), 700);
    return () => {
      window.clearTimeout(stop);
      observer?.disconnect();
    };
  }, [messages, sending]);

  // The effect above disconnects its observer after 700ms, so a long stream
  // would stop following. This one is cheap enough to run on every flush.
  // It yields to a reader who has scrolled up: the threshold absorbs the
  // couple of lines a single 50ms flush can add without counting as scrolled.
  useEffect(() => {
    if (!streamingText) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const fromBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    if (fromBottom > 120) return;
    viewport.scrollTop = viewport.scrollHeight;
  }, [streamingText]);

  // The caller raises this when it has just put the chat in front of the
  // reader and the next thing they want is the keyboard.
  useEffect(() => {
    if (!focusKey) return;
    textareaRef.current?.focus();
  }, [focusKey]);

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

  // Fills the composer and hands the caret over. Deliberately does not submit:
  // the user reads it, edits it, and sends it themselves. Both the openers and
  // the `/` menu end here, so a command behaves like a draft you wrote.
  function fillComposer(prompt: string) {
    onDraftChange(prompt);
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    const end = prompt.length;
    textarea.setSelectionRange(end, end);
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

  // One message, with the context-cut marker above it when the cut falls
  // here. Taken out of the map body so the transcript can be rendered in two
  // slices with the import card between them, without duplicating any of it.
  // `index` is the message's index in `messages`, not in its slice: it only
  // feeds the key fallback, which has to stay unique across both slices.
  function renderMessage(message: ChatMessage, index: number) {
    return (
      <motion.div
        key={message.id ?? `${message.role}-${index}-${message.timestamp ?? ""}`}
        className="min-w-0"
        variants={messageVariants}
        initial="hidden"
        animate="visible"
        exit="exit"
      >
        {/* Sits where the model's view of the chat begins. Above it
            the messages are still here, still yours -- they are just
            not in the request any more. */}
        {contextCutMessageId && message.id === contextCutMessageId ? (
          <div ref={cutMarkerRef} className="mb-3 border-t border-dashed border-border/70 pt-3">
            <p className="text-[0.7rem] font-medium uppercase tracking-wide text-muted-foreground">
              {contextCutTitle}
            </p>
            {contextCutDetail ? (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {contextCutDetail}
              </p>
            ) : null}
          </div>
        ) : null}
        <ChatMessageCard
          message={message}
          sending={sending}
          currentSource={currentSource}
          onRestoreEdit={onRestoreEdit}
          tailorActions={tailorActions}
          familyActions={familyActions}
        />
      </motion.div>
    );
  }

  // Where the import's turn ends. The shell computes it from the run's
  // `started_at` against each message's own timestamp (`importCardIndex`);
  // absent, or past the end of the transcript, means the import is still the
  // latest turn and the card is pinned last.
  const cardIndex = Math.min(
    importCardIndex ?? messages.length,
    messages.length,
  );
  const tailorCard = tailorRunView ? (
    <TailorRunCard
      view={tailorRunView}
      actionPending={tailorRunActionPending}
      onRetry={() => onTailorRunRetry?.()}
    />
  ) : null;
  const importCard = importView ? (
    <ImportProgressCard
      view={importView}
      elapsedSeconds={importElapsedSeconds ?? 0}
      actionPending={importActionPending}
      onRetry={() => onImportRetry?.()}
      onResume={() => onImportResume?.()}
    />
  ) : null;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background">
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden px-4">
        <ScrollArea className="chat-scroll h-full min-w-0" viewportRef={viewportRef}>
          <div className="min-w-0 space-y-4 pt-4 pb-10">
            {/* The tailor pass's card opens the thread. It is deliberately
                above the empty-state hint and outside its condition: while
                the pass runs there are no messages yet, and the hint ("say
                what you want changed") is the wrong thing to say to someone
                watching their resume be reviewed. */}
            {tailorCard}
            {messages.length === 0 && !sending && !tailorCard ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{emptyHint}</p>
                {suggestions && suggestions.length > 0 ? (
                  <ul className="space-y-1.5">
                    {suggestions.map((suggestion) => (
                      <li key={suggestion.key}>
                        <button
                          type="button"
                          data-testid={`chat-suggestion-${suggestion.key}`}
                          className="w-full rounded-md border border-border px-3 py-2 text-left text-sm transition-colors hover:border-ring hover:bg-muted/50"
                          onClick={() => fillComposer(suggestion.prompt)}
                        >
                          {suggestion.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {commandsHint && commandList.length > 0 ? (
                  <p className="text-xs text-muted-foreground">{commandsHint}</p>
                ) : null}
              </div>
            ) : null}
            <AnimatePresence initial={false}>
              {messages.slice(0, cardIndex).map((message, index) => renderMessage(message, index))}
            </AnimatePresence>
            {/* The import's progress card, at the end of the import's own
                turn. While the import is the latest turn `cardIndex` is the
                message count, so this renders empty here and the card sits
                below the reasoning panel instead -- pinned last, with tool
                messages appending above it. Once a later turn exists the card
                stays where its turn ended rather than following the bottom of
                the pane forever. */}
            {importCard && cardIndex < messages.length ? importCard : null}
            <AnimatePresence initial={false}>
              {messages
                .slice(cardIndex)
                .map((message, index) => renderMessage(message, cardIndex + index))}
            </AnimatePresence>
            {/* The thinking panel, and the honest version of it being empty.
                No model fills it reliably: measured over 8 live turns each,
                claude-haiku-5-5 carried a reasoning summary on 5, gpt-6.1-terra
                on 3 and gpt-6-luna on 1, and every row came back silent on a
                plain structural edit (see model_catalog._OPENAI_REASONING).
                So the empty case is the common case on every row, and it used
                to render as three anonymous bouncing dots with no panel at
                all -- which reads as a feature that broke rather than as a
                step the model did not narrate. It is one element in both
                states, so a summary that arrives late fills the panel already
                on screen instead of appearing from nowhere. */}
            {reasoningText || (sending && !streamingText) ? (
              <div className="min-w-0 rounded-md border border-dashed border-border/60 bg-muted/30 px-3 py-2">
                {(reasoningText ? thinkingLabel : workingLabel) ? (
                  <p className="mb-1 text-[0.7rem] font-medium uppercase tracking-wide text-muted-foreground">
                    {reasoningText ? thinkingLabel : workingLabel}
                  </p>
                ) : null}
                {reasoningText ? (
                  <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                    {reasoningText}
                  </p>
                ) : (
                  <div className="flex items-center gap-2">
                    <LoadingMessage />
                    {/* Only once a tool call or a word of the answer has
                        landed. Before that there is nothing to explain the
                        absence of -- and a summary may still arrive in a
                        later round, so this says "step", not "turn". */}
                    {turnProgressed && noReasoningLabel ? (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {noReasoningLabel}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}
            {/* Pinned last in the turn: mounted here, after every message and
                the reasoning panel above, so a tool message from a running
                import always appends above it rather than pushing past it.
                Only while the import *is* the last turn -- otherwise the card
                has already been placed at its own turn boundary above. */}
            {importCard && cardIndex >= messages.length ? importCard : null}
            {streamingText ? (
              <div className="min-w-0">
                <ChatMessageCard
                  message={{ role: "assistant", content: streamingText }}
                  sending={sending}
                  currentSource={currentSource}
                  onRestoreEdit={onRestoreEdit}
                  tailorActions={tailorActions}
                  familyActions={familyActions}
                />
              </div>
            ) : null}
            {/* The bare dots used to live here. They are now inside the panel
                above, which owns every waiting state of a running turn. */}
            {/* Last line of the transcript, because that is where the reader
                is after every turn -- the divider that explains this sits
                where the trim happens, which can be fifty messages up. */}
            {contextCutMessageId ? (
              <p className="flex flex-wrap items-baseline gap-x-1.5 pt-1 text-[0.7rem] leading-snug text-muted-foreground">
                <span>{contextCutTitle}</span>
                {contextCutJumpLabel ? (
                  <button
                    type="button"
                    className="underline underline-offset-2 hover:text-foreground"
                    onClick={() =>
                      cutMarkerRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      })
                    }
                  >
                    {contextCutJumpLabel}
                  </button>
                ) : null}
              </p>
            ) : null}
          </div>
        </ScrollArea>
        {scrolledUp ? (
          <button
            type="button"
            aria-label={scrollToLatestLabel}
            title={scrollToLatestLabel}
            onClick={() => {
              const viewport = viewportRef.current;
              viewport?.scrollTo({ top: viewport.scrollHeight, behavior: "smooth" });
            }}
            className="absolute bottom-3 right-6 z-10 flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-md transition hover:text-foreground"
          >
            <ArrowDown className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {usage?.refusal ? (
        <UsageLimitCard
          refusal={usage.refusal}
          title={usage.labels.limitTitle}
          offer={usage.labels.offer}
          resetLabel={usage.labels.limitReset}
          signInLabel={usage.labels.signIn}
          settingsLabel={usage.labels.settings}
          learnMoreLabel={usage.labels.learnMore}
          onDismiss={usage.onDismissRefusal}
          dismissLabel={usage.labels.dismiss}
        />
      ) : null}
      <form
        className="chat-composer"
        onSubmit={onSubmit}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {usage ? (
          <UsageMeter
            usage={usage.usage}
            label={usage.labels.meter}
            resetLabel={usage.labels.reset}
          />
        ) : null}
        {commandsOpen ? (
          <div className="chat-command-menu">
            {commandsTitle ? (
              <p className="chat-command-menu-title">{commandsTitle}</p>
            ) : null}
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
                  {referencePageLabel ? (
                    <span className="chat-reference-page">
                      {referencePageLabel(reference.page)}
                    </span>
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
            aria-activedescendant={
              activeCommand ? `chat-command-${activeCommand.key}` : undefined
            }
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
    </div>
  );
}
