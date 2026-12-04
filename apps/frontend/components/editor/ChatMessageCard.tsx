"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  BookOpen,
  BookmarkPlus,
  Briefcase,
  Check,
  ChevronDown,
  ClipboardList,
  FilePenLine,
  FilePlus2,
  FileSearch,
  Globe,
  LayoutTemplate,
  ListChecks,
  ListFilter,
  LogIn,
  Paperclip,
  Redo2,
  TableProperties,
  TextQuote,
  Undo2,
  UserRoundSearch,
  Wrench,
  X,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import type { ChatMessage, MemoryItem, MemoryStatus } from "@/lib/api";
import MarkdownBody from "@/components/editor/MarkdownBody";
import EditDiff from "@/components/editor/EditDiff";
import {
  clipText,
  createdTailor,
  editCheckpointAction,
  jobProfileMatchCount,
  jobSearchCount,
  memoryProposal,
  readJobPosting,
  parseAttachedUserMessage,
  parseTemplateSwitchPayload,
  parseToolPayload,
  templateFieldKey,
  toolErrorMessage,
  type ToolPayload,
} from "@/lib/chat-tools";
import { diffFromEditPayload } from "@/lib/edit-diff";
import { parseReferencedUserMessage } from "@/lib/chat-reference";
import {
  MAP_REQUIREMENTS_TOOL,
  PROPOSE_ACTIONS_TOOL,
  parseActionList,
  parseRequirementMap,
  type TailorActionList,
  type TailorCardActions,
} from "@/lib/tailor-actions";
import TailorReview from "@/components/editor/TailorReview";
import TailorSuggestions from "@/components/editor/TailorSuggestions";

export type FamilyCardActions = {
  memoryById: Record<string, MemoryItem>;
  memoryLoaded: boolean;
  signedIn: boolean;
  loginHref: string;
  busyMemoryId: string | null;
  onAcceptMemory: (id: string) => void;
  onDismissMemory: (id: string) => void;
  onOpenResume: (id: string) => void;
};

type Props = {
  message: ChatMessage;
  sending?: boolean;
  currentSource?: string;
  onRestoreEdit?: (source: string) => void;
  familyActions?: FamilyCardActions;
  tailorActions?: TailorCardActions;
  /**
   * The two halves of a tailor comparison, joined by `pairTailorCards` over
   * the whole transcript -- a card cannot see the message after it.
   *
   * `mergedActions` are the suggestions drawn inside this requirement
   * review; `folded` says this message's own suggestions are already drawn
   * in a review above, so it renders nothing. Both absent -- the admin
   * transcript viewer -- and the two cards stand on their own as before.
   */
  mergedActions?: TailorActionList | null;
  folded?: boolean;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function atsCounts(result: unknown): { passed: number; total: number } | null {
  if (!result || typeof result !== "object") return null;
  const rec = result as { passed?: unknown; total?: unknown; checks?: unknown };
  const total =
    typeof rec.total === "number"
      ? rec.total
      : Array.isArray(rec.checks)
        ? rec.checks.length
        : null;
  const passed = typeof rec.passed === "number" ? rec.passed : null;
  if (passed == null || total == null) return null;
  return { passed, total };
}

function layoutCounts(
  result: unknown,
): { pages: number; findings: number; asked: number } | null {
  if (!result || typeof result !== "object") return null;
  const rec = result as { pages?: unknown; findings?: unknown; visual?: unknown };
  if (typeof rec.pages !== "number") return null;
  const visual = rec.visual as { answers?: unknown } | undefined;
  return {
    pages: rec.pages,
    findings: Array.isArray(rec.findings) ? rec.findings.length : 0,
    asked: Array.isArray(visual?.answers) ? visual.answers.length : 0,
  };
}

function sourceLength(result: unknown): number | null {
  if (!result || typeof result !== "object") return null;
  const source = (result as { source?: unknown }).source;
  return typeof source === "string" ? source.length : null;
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

function toolHeadline(payload: ToolPayload | null, t: Translate): {
  title: string;
  detail: string | null;
  failed: boolean;
  showCheck: boolean;
} {
  if (!payload) {
    return { title: t("toolUnknown", { name: "tool" }), detail: null, failed: false, showCheck: false };
  }
  const error = toolErrorMessage(payload);
  if (payload.name === "read_typst") {
    const chars = sourceLength(payload.result);
    return {
      title: t("toolRead"),
      detail: chars != null ? t("toolReadHint", { count: chars }) : t("toolReadHintPlain"),
      failed: Boolean(error),
      showCheck: !error,
    };
  }
  if (payload.name === "read_ats") {
    const counts = atsCounts(payload.result);
    return {
      title: t("toolAts"),
      detail: counts
        ? counts.passed === counts.total
          ? t("toolAtsAllPass")
          : t("toolAtsHint", { passed: counts.passed, total: counts.total })
        : null,
      failed: Boolean(error),
      showCheck: !error,
    };
  }
  if (payload.name === "read_layout") {
    const counts = layoutCounts(payload.result);
    const detail = !counts
      ? null
      : counts.findings > 0
        ? t("toolLayoutHint", { pages: counts.pages, findings: counts.findings })
        : counts.asked > 0
          ? t("toolLayoutAsked", { pages: counts.pages, asked: counts.asked })
          : t("toolLayoutClean", { pages: counts.pages });
    return {
      title: t("toolLayout"),
      detail: error ?? detail,
      failed: Boolean(error),
      showCheck: !error,
    };
  }
  if (payload.name === "web_search") {
    const query = asString(payload.arguments.query);
    return {
      title: t("toolSearch"),
      detail: query ? t("toolSearchQuery", { query: clipText(query, 80) }) : t("toolSearchPlain"),
      failed: Boolean(error),
      showCheck: !error,
    };
  }
  if (payload.name === "apply_typst_edit") {
    if (error) {
      return { title: t("toolEditFailed"), detail: error, failed: true, showCheck: false };
    }
    const result = payload.result;
    const changed =
      result && typeof result === "object" && "changed" in result
        ? Boolean((result as { changed: unknown }).changed)
        : null;
    if (changed === false) {
      return { title: t("toolEditNoChange"), detail: null, failed: false, showCheck: false };
    }
    const search = asString(payload.arguments.search);
    const replace = asString(payload.arguments.replace);
    if (search && replace && search.length <= 80 && replace.length <= 80) {
      return {
        title: t("toolEdit"),
        detail: t("toolEditReplace", { search: clipText(search, 48), replace: clipText(replace, 48) }),
        failed: false,
        showCheck: true,
      };
    }
    const start = payload.arguments.start;
    const end = payload.arguments.end;
    if (typeof start === "number" && typeof end === "number") {
      return {
        title: t("toolEdit"),
        detail: t("toolEditRange", { start, end }),
        failed: false,
        showCheck: true,
      };
    }
    return { title: t("toolEdit"), detail: null, failed: false, showCheck: true };
  }
  if (payload.name === "read_master") {
    return { title: t("toolReadMaster"), detail: null, failed: Boolean(error), showCheck: !error };
  }
  if (payload.name === "create_tailor") {
    const created = createdTailor(payload);
    return {
      title: t("toolCreateTailor"),
      detail: error ?? created?.title ?? null,
      failed: Boolean(error),
      showCheck: Boolean(created),
    };
  }
  if (payload.name === "search_jobs") {
    const total = jobSearchCount(payload);
    return {
      title: t("toolSearchJobs"),
      detail:
        error ??
        (total == null
          ? null
          : total === 0
            ? t("toolSearchJobsNone")
            : t("toolSearchJobsHint", { count: total })),
      failed: Boolean(error),
      showCheck: !error,
    };
  }
  if (payload.name === "read_job") {
    const posting = readJobPosting(payload);
    return {
      title: t("toolReadJob"),
      detail:
        error ??
        (posting
          ? t("toolReadJobHint", {
              title: clipText(posting.title, 40),
              company: clipText(posting.company, 24),
            })
          : null),
      failed: Boolean(error),
      showCheck: !error,
    };
  }
  if (payload.name === MAP_REQUIREMENTS_TOOL) {
    // No detail line: the table below is the detail, and a count repeated
    // above it reads as two different numbers at a glance.
    return {
      title: t("toolMapRequirements"),
      detail: error,
      failed: Boolean(error),
      showCheck: !error,
    };
  }

  if (payload.name === PROPOSE_ACTIONS_TOOL) {
    return {
      title: t("toolProposeActions"),
      detail: error,
      failed: Boolean(error),
      showCheck: !error,
    };
  }

  if (payload.name === "read_my_job_profile") {
    const result = payload.result as { requires_login?: unknown } | null;
    const needsLogin = Boolean(
      result && typeof result === "object" && result.requires_login,
    );
    const matches = jobProfileMatchCount(payload);
    return {
      title: t("toolJobProfile"),
      detail: needsLogin
        ? t("toolJobProfileSignIn")
        : (error ?? (matches != null ? t("toolJobProfileHint", { count: matches }) : null)),
      failed: Boolean(error),
      showCheck: !error && !needsLogin,
    };
  }
  if (payload.name === "propose_memory") {
    const proposal = memoryProposal(payload);
    return {
      title: t("toolProposeMemory"),
      detail: error ?? proposal?.text ?? null,
      failed: Boolean(error),
      showCheck: false,
    };
  }
  return {
    title: t("toolUnknown", { name: payload.name }),
    detail: error,
    failed: Boolean(error),
    showCheck: !error,
  };
}

function ToolIcon({ name, failed }: { name: string; failed: boolean }) {
  const className = "h-3.5 w-3.5 shrink-0";
  if (failed) return <X className={className} aria-hidden="true" />;
  if (name === "read_typst") return <FileSearch className={className} aria-hidden="true" />;
  if (name === "read_ats") return <ClipboardList className={className} aria-hidden="true" />;
  if (name === "read_layout") return <LayoutTemplate className={className} aria-hidden="true" />;
  if (name === "web_search") return <Globe className={className} aria-hidden="true" />;
  if (name === "apply_typst_edit") return <FilePenLine className={className} aria-hidden="true" />;
  if (name === "read_master") return <BookOpen className={className} aria-hidden="true" />;
  if (name === "create_tailor") return <FilePlus2 className={className} aria-hidden="true" />;
  if (name === "propose_memory") return <BookmarkPlus className={className} aria-hidden="true" />;
  if (name === "search_jobs") return <ListFilter className={className} aria-hidden="true" />;
  if (name === "read_job") return <Briefcase className={className} aria-hidden="true" />;
  if (name === "read_my_job_profile")
    return <UserRoundSearch className={className} aria-hidden="true" />;
  if (name === MAP_REQUIREMENTS_TOOL) return <TableProperties className={className} aria-hidden="true" />;
  if (name === PROPOSE_ACTIONS_TOOL) return <ListChecks className={className} aria-hidden="true" />;
  return <Wrench className={className} aria-hidden="true" />;
}

const smallActionClassName =
  "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium disabled:pointer-events-none disabled:opacity-50";

export function memoryStatusFor(
  itemId: string,
  actions: Pick<FamilyCardActions, "memoryById" | "memoryLoaded">,
): MemoryStatus {
  const item = actions.memoryById[itemId];
  if (item) return item.status;
  return actions.memoryLoaded ? "dismissed" : "pending";
}

export function MemoryDecision({
  itemId,
  actions,
}: {
  itemId: string;
  actions: FamilyCardActions;
}) {
  const t = useTranslations("editor");
  const status = memoryStatusFor(itemId, actions);
  const busy = actions.busyMemoryId === itemId;
  if (status === "accepted") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-success" data-testid="memory-accepted">
        <Check className="size-3.5" aria-hidden="true" />
        {t("memoryRemembered")}
      </span>
    );
  }
  if (status === "dismissed") {
    return (
      <span className="text-xs text-muted-foreground" data-testid="memory-dismissed">
        {t("memoryDismissed")}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {actions.signedIn ? (
        <button
          type="button"
          data-testid="memory-accept"
          disabled={busy}
          className={cn(smallActionClassName, "bg-primary text-primary-foreground hover:bg-primary/90")}
          onClick={() => actions.onAcceptMemory(itemId)}
        >
          <Check className="size-3.5" aria-hidden="true" />
          {t("memoryRemember")}
        </button>
      ) : (
        <Link
          href={actions.loginHref}
          data-testid="memory-login"
          className={cn(smallActionClassName, "bg-primary text-primary-foreground hover:bg-primary/90")}
        >
          <LogIn className="size-3.5" aria-hidden="true" />
          {t("memoryLogin")}
        </Link>
      )}
      <button
        type="button"
        data-testid="memory-dismiss"
        disabled={busy}
        className={cn(smallActionClassName, "text-muted-foreground hover:bg-accent hover:text-foreground")}
        onClick={() => actions.onDismissMemory(itemId)}
      >
        {t("memoryDismiss")}
      </button>
    </span>
  );
}

function FamilyToolAction({
  payload,
  actions,
}: {
  payload: ToolPayload | null;
  actions?: FamilyCardActions;
}) {
  const t = useTranslations("editor");
  if (!actions) return null;
  const proposal = memoryProposal(payload);
  if (proposal) {
    return (
      <div className="mt-1.5 flex pl-8">
        <MemoryDecision itemId={proposal.itemId} actions={actions} />
      </div>
    );
  }
  const tailor = createdTailor(payload);
  if (tailor) {
    return (
      <div className="mt-1.5 flex pl-8">
        <button
          type="button"
          data-testid="tool-open-tailor"
          className={cn(smallActionClassName, "text-foreground hover:bg-accent")}
          onClick={() => actions.onOpenResume(tailor.id)}
        >
          {t("toolCreateTailorOpen", { title: tailor.title })}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }
  return null;
}

function sourceLinks(payload: ToolPayload): { url: string; title: string }[] {
  const result = payload.result;
  if (!result || typeof result !== "object") return [];
  const raw = (result as { sources?: unknown }).sources;
  if (!Array.isArray(raw)) return [];
  const links: { url: string; title: string }[] = [];
  for (const entry of raw) {
    if (typeof entry === "string" && entry) {
      links.push({ url: entry, title: entry });
      continue;
    }
    if (entry && typeof entry === "object") {
      const url = (entry as { url?: unknown }).url;
      const title = (entry as { title?: unknown }).title;
      if (typeof url === "string" && url) {
        links.push({ url, title: typeof title === "string" && title.trim() ? title.trim() : url });
      }
    }
  }
  return links;
}

function ToolDetails({ payload }: { payload: ToolPayload }) {
  const t = useTranslations("editor");
  const search = asString(payload.arguments.search);
  const replace = asString(payload.arguments.replace);
  const error = toolErrorMessage(payload);
  const chars = sourceLength(payload.result);
  const links = sourceLinks(payload);

  return (
    <div className="mt-2 space-y-2 border-t border-border pt-2 text-[11px] leading-relaxed text-muted-foreground">
      {search ? (
        <p>
          <span className="font-medium text-muted-foreground">{t("toolFrom")} </span>
          {clipText(search, 160)}
        </p>
      ) : null}
      {replace ? (
        <p>
          <span className="font-medium text-muted-foreground">{t("toolTo")} </span>
          {clipText(replace, 160)}
        </p>
      ) : null}
      {chars != null ? <p>{t("toolReadHint", { count: chars })}</p> : null}
      {links.length > 0 ? (
        <ul className="space-y-1">
          {links.map((link) => (
            <li key={link.url}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all underline decoration-rule underline-offset-2 hover:text-clay"
              >
                {clipText(link.title, 80)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="text-destructive">{error}</p> : null}
    </div>
  );
}

function RestoreButton({
  disabled,
  kind,
  label,
  onClick,
}: {
  disabled: boolean;
  kind: "restore" | "reapply";
  label: string;
  onClick: () => void;
}) {
  const Icon = kind === "reapply" ? Redo2 : Undo2;
  return (
    <button
      type="button"
      data-testid={kind === "reapply" ? "tool-edit-reapply" : "tool-edit-restore"}
      disabled={disabled}
      className="tool-edit-action inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
      onClick={onClick}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </button>
  );
}

function TemplateSwitchCard({ message }: { message: ChatMessage }) {
  const t = useTranslations("editor");
  const payload = parseTemplateSwitchPayload(message.content);
  // An unparseable payload -- a row shape this build does not know yet, or
  // plain corruption -- renders nothing rather than the raw JSON a plain
  // assistant bubble would otherwise show for this role.
  if (!payload) return null;
  const notes = [
    ...payload.dropped.map((path) => ({
      key: `dropped-${path}`,
      text: t("templateSwitchDropped", { field: t(templateFieldKey(path)) }),
    })),
    ...payload.degraded.map((path) => ({
      key: `degraded-${path}`,
      text: t("templateSwitchDegraded", { field: t(templateFieldKey(path)) }),
    })),
  ];

  return (
    <div className="flex w-full justify-start">
      <div className="w-full max-w-[90vw] rounded-lg border border-border bg-sheet px-3 py-2 text-sm text-foreground">
        <p className="flex items-center gap-2 font-medium tracking-tight">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-paper text-muted-foreground">
            <LayoutTemplate className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            {t("templateSwitchApplied", { name: payload.name, version: payload.version })}
          </span>
        </p>
        {notes.length > 0 ? (
          <ul className="mt-1 space-y-0.5 pl-8 text-xs text-muted-foreground">
            {notes.map((note) => (
              <li key={note.key}>{note.text}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function ToolCallCard({
  message,
  sending = false,
  currentSource = "",
  onRestoreEdit,
  familyActions,
  tailorActions,
  mergedActions,
  folded = false,
}: {
  message: ChatMessage;
  sending?: boolean;
  currentSource?: string;
  onRestoreEdit?: (source: string) => void;
  familyActions?: FamilyCardActions;
  tailorActions?: TailorCardActions;
  mergedActions?: TailorActionList | null;
  folded?: boolean;
}) {
  const t = useTranslations("editor");
  const payload = parseToolPayload(message.content);
  const { title, detail, failed, showCheck } = toolHeadline(payload, t as Translate);
  const name = payload?.name ?? "tool";
  const checkpoint = onRestoreEdit ? editCheckpointAction(payload, currentSource) : null;
  const actionButton =
    checkpoint && onRestoreEdit ? (
      <RestoreButton
        disabled={sending}
        kind={checkpoint.kind}
        label={checkpoint.kind === "reapply" ? t("toolEditReapply") : t("toolEditRestore")}
        onClick={() => onRestoreEdit(checkpoint.source)}
      />
    ) : null;
  const diffLines =
    payload && payload.name === "apply_typst_edit" && !failed ? diffFromEditPayload(payload) : [];
  // Both tools render their arguments as a card of their own, so the generic
  // raw-argument <details> below would just print the same JSON twice.
  const requirementMap = failed ? null : parseRequirementMap(payload);
  const actionList = failed ? null : parseActionList(payload);
  // Already drawn inside the requirement review above, so this message has
  // nothing left to say -- not even its own header. `pairTailorCards` only
  // folds a list it could parse, so a failed call still gets its error card.
  if (folded && !failed && payload?.name === PROPOSE_ACTIONS_TOOL) return null;
  const showDetails = Boolean(
    payload &&
      payload.name !== "apply_typst_edit" &&
      payload.name !== "read_typst" &&
      payload.name !== "read_ats" &&
      payload.name !== MAP_REQUIREMENTS_TOOL &&
      payload.name !== PROPOSE_ACTIONS_TOOL &&
      (asString(payload.arguments.search) ||
        asString(payload.arguments.replace) ||
        asString(payload.arguments.query) ||
        sourceLinks(payload).length > 0 ||
        toolErrorMessage(payload)),
  );

  return (
    <div className="flex w-full justify-start">
      <div
        className={cn(
          "w-full max-w-[90vw] rounded-lg border px-3 py-2 text-sm",
          failed
            ? "border-destructive/30 bg-destructive/10 text-destructive"
            : "border-border bg-sheet text-foreground",
        )}
      >
        <p className="flex items-center gap-2 font-medium tracking-tight">
          <span
            className={cn(
              "flex h-6 w-6 items-center justify-center rounded-full",
              failed
                ? "bg-destructive/15 text-destructive"
                : "bg-paper text-muted-foreground",
            )}
          >
            <ToolIcon name={name} failed={failed} />
          </span>
          <span className="min-w-0 flex-1">{title}</span>
          {showCheck ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
          ) : null}
        </p>
        {detail && diffLines.length === 0 ? (
          <p className="mt-1 pl-8 text-xs text-muted-foreground">{detail}</p>
        ) : null}
        {diffLines.length > 0 ? (
          <div className="mt-1 pl-8">
            <EditDiff lines={diffLines} action={actionButton} />
          </div>
        ) : actionButton ? (
          <div className="mt-1 flex pl-8">
            <div className="ml-auto">{actionButton}</div>
          </div>
        ) : null}
        {requirementMap ? (
          <TailorReview
            map={requirementMap}
            list={mergedActions ?? null}
            currentSource={currentSource}
            actions={tailorActions}
          />
        ) : null}
        {actionList ? (
          <TailorSuggestions
            list={actionList}
            currentSource={currentSource}
            actions={tailorActions}
          />
        ) : null}
        {!failed ? <FamilyToolAction payload={payload} actions={familyActions} /> : null}
        {showDetails && payload ? (
          <details className="group pl-8">
            <summary className="mt-1 flex cursor-pointer list-none items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground">
              <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" aria-hidden="true" />
              {t("toolDetails")}
            </summary>
            <ToolDetails payload={payload} />
          </details>
        ) : null}
      </div>
    </div>
  );
}

export default function ChatMessageCard({
  message,
  sending,
  currentSource,
  onRestoreEdit,
  familyActions,
  tailorActions,
  mergedActions,
  folded,
}: Props) {
  const locale = useLocale();
  const t = useTranslations("editor");
  const isUser = message.role === "user";
  const time = message.timestamp ? new Date(message.timestamp) : null;

  if (message.role === "system") {
    return <TemplateSwitchCard message={message} />;
  }

  if (message.role === "tool") {
    return (
      <ToolCallCard
        message={message}
        sending={sending}
        currentSource={currentSource}
        onRestoreEdit={onRestoreEdit}
        familyActions={familyActions}
        tailorActions={tailorActions}
        mergedActions={mergedActions}
        folded={folded}
      />
    );
  }

  if (!isUser) {
    return (
      <div className="w-full min-w-0 max-w-full text-foreground">
        <MarkdownBody text={message.content} />
      </div>
    );
  }

  const { filename, text: body } = parseAttachedUserMessage(message.content);
  // The quotes the person clicked in the preview are part of the message content -- they
  // have to be, or the model would lose them on the next turn (see `lib/chat-reference`).
  // Taken back out here so the bubble shows a quote in the reader's own language instead
  // of the English line the model was addressed with.
  const { references, text } = parseReferencedUserMessage(body);

  return (
    <div className="flex w-full justify-end">
      <div className="w-fit max-w-[min(90%,32rem)] rounded-lg bg-primary px-4 py-2 text-primary-foreground">
        {filename ? (
          <p className="mb-1.5 flex items-center gap-1.5 text-xs text-primary-foreground/90">
            <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">{filename}</span>
          </p>
        ) : null}
        {references.map((reference, index) => (
          <div key={`${index}:${reference.page ?? "x"}`} className="chat-bubble-reference">
            <TextQuote className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="chat-bubble-reference-page">
                {reference.page === null
                  ? t("referenceSuggestion")
                  : t("referencePage", { page: reference.page })}
              </span>
              {reference.text}
            </span>
          </div>
        ))}
        {text ? (
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{text}</p>
        ) : null}
        {time && !Number.isNaN(time.getTime()) ? (
          <p className="mt-1 text-xs text-primary-foreground/70">
            {time.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}
          </p>
        ) : null}
      </div>
    </div>
  );
}
