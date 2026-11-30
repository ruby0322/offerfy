import type { ModelRow, ModelTable, UsageTierRow, UsageTiers } from "@/lib/usage-tiers";
import type { ImportSnapshot, ImportStepStatus } from "@/lib/import-progress";
import { isTailorRunSnapshot, type TailorRunSnapshot } from "@/lib/tailor-run";
import {
  parseProjection,
  type EditIntent,
  type Projection,
} from "@/lib/structured-fields";

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function errorMessage(body: unknown, fallback: string): string {
  if (typeof body === "string" && body.trim()) return body;
  if (body && typeof body === "object") {
    const rec = body as Record<string, unknown>;
    if (typeof rec.detail === "string") return rec.detail;
    if (typeof rec.message === "string") return rec.message;
    if (typeof rec.error === "string") return rec.error;
    if (Array.isArray(rec.detail) && rec.detail[0]) {
      const first = rec.detail[0] as Record<string, unknown>;
      if (typeof first.msg === "string") return first.msg;
    }
  }
  return fallback;
}

const COMPILE_FAIL_PREFIX = /^Typst compile failed:\s*/i;

export function typstCompileDetail(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  if (err.status !== 400 && err.status !== 500 && err.status !== 504) return null;
  const raw = err.message.trim();
  if (!raw) return null;
  if (
    COMPILE_FAIL_PREFIX.test(raw) ||
    /timed out/i.test(raw) ||
    /produced no output/i.test(raw)
  ) {
    return raw.replace(COMPILE_FAIL_PREFIX, "").trim() || raw;
  }
  return raw;
}

export async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, init);
  const body = await parseBody(res);
  if (!res.ok) {
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
  return body as T;
}

export async function apiBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const res = await apiFetch(path, init);
  if (!res.ok) {
    const body = await parseBody(res);
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
  return res.blob();
}

export type ResumeSource = "create" | "upload";

export type ImportStatus = "idle" | "pending" | "done" | "failed";

export type ResumeKind = "master" | "tailor";

export type Resume = {
  id: string;
  title?: string | null;
  typst_source: string;
  source?: ResumeSource;
  locale?: string;
  import_status?: ImportStatus;
  created_at?: string;
  updated_at?: string;
  published_revision_id?: string | null;
  unpublished_changes?: boolean;
  kind?: ResumeKind;
  parent_resume_id?: string | null;
  target_label?: string | null;
  target_context?: string | null;
};

export type FamilyMember = {
  id: string;
  title: string;
  kind: ResumeKind;
  target_label?: string | null;
  updated_at?: string | null;
};

export type ResumeFamily = {
  master: FamilyMember;
  tailors: FamilyMember[];
};

export type MemoryStatus = "pending" | "accepted" | "dismissed";

export type MemoryItem = {
  id: string;
  text: string;
  status: MemoryStatus;
  source_resume_id?: string | null;
  created_at: string;
};

export type ChatMessage = {
  id?: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  /** When the server wrote the row, as aware ISO. Absent on a message this
   *  client appended optimistically, which carries `timestamp` instead. */
  created_at?: string;
  timestamp?: string;
};

export type AtsCheck = {
  name: string;
  passed: boolean;
};

export type AtsReport = {
  checks: AtsCheck[];
};

export type AuthUser = {
  id?: string;
  email?: string | null;
  locale?: string | null;
  picture?: string | null;
  /** The chosen handle, or null until they choose one. */
  username?: string | null;
  /** Their own name if they set one, else Google's. Never the email. */
  display_name?: string | null;
  is_admin?: boolean;
};

function asResume(data: unknown): Resume {
  if (data && typeof data === "object") {
    const rec = data as Record<string, unknown>;
    if (rec.resume && typeof rec.resume === "object") {
      return asResume(rec.resume);
    }
    const id = rec.id ?? rec.resume_id;
    if (typeof id === "string") {
      return { ...(rec as Resume), id };
    }
  }
  return data as Resume;
}

function asResumeList(data: unknown): Resume[] {
  if (Array.isArray(data)) return data as Resume[];
  if (data && typeof data === "object") {
    const rec = data as Record<string, unknown>;
    if (Array.isArray(rec.resumes)) return rec.resumes as Resume[];
    if (Array.isArray(rec.items)) return rec.items as Resume[];
  }
  return [];
}

function asMessages(data: unknown): ChatMessage[] {
  if (Array.isArray(data)) return data as ChatMessage[];
  if (data && typeof data === "object") {
    const rec = data as Record<string, unknown>;
    if (Array.isArray(rec.messages)) return rec.messages as ChatMessage[];
  }
  return [];
}

export async function createResume(payload: {
  title?: string;
  locale?: string;
}): Promise<Resume> {
  const data = await apiJson<unknown>("/api/v1/resumes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return asResume(data);
}

export async function uploadResume(payload: {
  file: File;
  title?: string;
  locale?: string;
}): Promise<Resume> {
  const form = new FormData();
  form.append("file", payload.file);
  if (payload.title) form.append("title", payload.title);
  if (payload.locale) form.append("locale", payload.locale);
  const data = await apiJson<unknown>("/api/v1/resumes/upload", {
    method: "POST",
    body: form,
  });
  return asResume(data);
}

export async function listResumes(): Promise<Resume[]> {
  const data = await apiJson<unknown>("/api/v1/resumes");
  return asResumeList(data);
}

export async function getResume(id: string): Promise<Resume> {
  return asResume(await apiJson<unknown>(`/api/v1/resumes/${id}`));
}

export async function putResumeSource(
  id: string,
  payload: { typst_source?: string; title?: string },
): Promise<Resume> {
  return asResume(
    await apiJson<unknown>(`/api/v1/resumes/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  );
}

export async function deleteResume(id: string): Promise<void> {
  const res = await apiFetch(`/api/v1/resumes/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await parseBody(res);
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
}

export async function createTailor(
  id: string,
  payload: {
    title: string;
    target_label?: string;
    target_context?: string;
    fork_from?: "master" | "current";
    job_id?: string;
  },
): Promise<Resume> {
  return asResume(
    await apiJson<unknown>(`/api/v1/resumes/${id}/tailors`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  );
}

export async function getResumeFamily(id: string): Promise<ResumeFamily> {
  return apiJson<ResumeFamily>(`/api/v1/resumes/${id}/family`);
}

export async function listMemory(id: string): Promise<MemoryItem[]> {
  const data = await apiJson<unknown>(`/api/v1/resumes/${id}/memory`);
  return Array.isArray(data) ? (data as MemoryItem[]) : [];
}

export async function acceptMemory(itemId: string): Promise<MemoryItem> {
  return apiJson<MemoryItem>(`/api/v1/memory/${itemId}/accept`, { method: "POST" });
}

export async function dismissMemory(itemId: string): Promise<MemoryItem> {
  return apiJson<MemoryItem>(`/api/v1/memory/${itemId}/dismiss`, { method: "POST" });
}

export async function deleteMemory(itemId: string): Promise<void> {
  const res = await apiFetch(`/api/v1/memory/${itemId}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await parseBody(res);
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
}

export type PreviewTextSpan = {
  text: string;
  /** Left edge, in the page SVG's own units -- one unit is one PDF point. */
  x: number;
  /** Top edge of the line, measured down from the top of the page. */
  y: number;
  width: number;
  height: number;
  /** Font size the line is set in, in the same units. */
  size: number;
};

/** One page's text, for laying a selectable copy over the picture of it. */
export type PreviewTextLayer = {
  width: number;
  height: number;
  spans: PreviewTextSpan[];
};

/**
 * One rendered line a unit occupies, in the text layer's own coordinates. There is no
 * `x`: a band is a full-width row, whatever else shares the line.
 */
export type PreviewBand = {
  /** 0-based, parallel to `pages`. */
  page: number;
  y: number;
  height: number;
};

export type PreviewPages = {
  /** One SVG document per page. */
  pages: string[];
  /** Parallel to `pages`, or empty when the text could not be recovered. */
  textLayers: PreviewTextLayer[];
  /**
   * Line-unit id -> the lines it occupies. `{}` whenever the server could not say, and
   * on every route that does not compute them (the public preview).
   */
  bands: Record<string, PreviewBand[]>;
};

function finiteNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function parseTextLayer(value: unknown): PreviewTextLayer | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.spans)) return null;
  const spans: PreviewTextSpan[] = [];
  for (const entry of record.spans) {
    if (!entry || typeof entry !== "object") continue;
    const span = entry as Record<string, unknown>;
    if (typeof span.text !== "string") continue;
    spans.push({
      text: span.text,
      x: finiteNumber(span, "x"),
      y: finiteNumber(span, "y"),
      width: finiteNumber(span, "width"),
      height: finiteNumber(span, "height"),
      size: finiteNumber(span, "size"),
    });
  }
  return {
    width: finiteNumber(record, "width"),
    height: finiteNumber(record, "height"),
    spans,
  };
}

function parseBands(value: unknown): Record<string, PreviewBand[]> {
  const out: Record<string, PreviewBand[]> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [id, rows] of Object.entries(value)) {
    if (!Array.isArray(rows)) continue;
    const kept: PreviewBand[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const band = row as Record<string, unknown>;
      // A band that does not say where it is would be drawn at the top of page 0.
      if (
        typeof band.page !== "number" ||
        !Number.isInteger(band.page) ||
        band.page < 0 ||
        typeof band.y !== "number" ||
        typeof band.height !== "number"
      ) {
        continue;
      }
      kept.push({ page: band.page, y: band.y, height: band.height });
    }
    if (kept.length > 0) out[id] = kept;
  }
  return out;
}

export function parsePreviewPages(data: unknown): PreviewPages {
  const empty: PreviewPages = { pages: [], textLayers: [], bands: {} };
  if (!data || typeof data !== "object") return empty;
  const record = data as Record<string, unknown>;
  if (!Array.isArray(record.pages)) return empty;
  const pages = record.pages.filter((page): page is string => typeof page === "string");
  const raw = Array.isArray(record.text_layers) ? record.text_layers : [];
  const layers = raw.map(parseTextLayer);
  // The layers are positional, so they are only usable as a complete set: one
  // missing entry would shift every page after it onto the wrong text.
  const aligned =
    layers.length === pages.length &&
    layers.every((layer): layer is PreviewTextLayer => layer !== null);
  return {
    pages,
    textLayers: aligned ? (layers as PreviewTextLayer[]) : [],
    bands: parseBands(record.bands),
  };
}

/**
 * The preview's pages, text layers and -- only when asked for -- the highlight bands.
 *
 * Bands cost the server a third typst subprocess and two projection parses, and only
 * the fields tab draws them, so they are off by default: this is the endpoint the
 * shell's autosave calls after every keystroke burst in the Typst tab.
 */
export async function getPreviewPages(
  id: string,
  withBands = false,
): Promise<PreviewPages> {
  const query = withBands ? "?bands=1" : "";
  return parsePreviewPages(
    await apiJson<unknown>(`/api/v1/resumes/${id}/preview${query}`),
  );
}

/**
 * A 2xx whose body is not the shape the caller needs: an API older than this build,
 * a proxy answering with its own page, a field renamed on the wire.
 *
 * It exists so the fields tab can tell that apart from a document that genuinely has
 * nothing to edit. `parsePreviewPages` answers a malformed body with an empty preview
 * and that is right for a picture, but the same move on the projection tells the person
 * their resume is empty when the truth is that the server is older than the page.
 */
export class MalformedResponseError extends Error {
  path: string;

  constructor(path: string) {
    super(`Malformed response from ${path}`);
    this.name = "MalformedResponseError";
    this.path = path;
  }
}

export async function getProjection(id: string): Promise<Projection> {
  const path = `/api/v1/resumes/${id}/projection`;
  const projection = parseProjection(await apiJson<unknown>(path));
  if (!projection) throw new MalformedResponseError(path);
  return projection;
}

/**
 * One edit intent. Defined with the projection it is built from -- `lineIntent` and
 * `argIntent` are the only things that make one, and they are pure and tested.
 */
export type IntentBody = EditIntent;

export type EditResult = {
  hash: string;
  typstSource: string;
  projection: Projection;
  preview: PreviewPages;
};

/**
 * Apply one intent. Throws `ApiError` on a refusal; `editRefusalOf(err.body)` reads the
 * code (`stale_hash`, `expect_mismatch`, `compile_failed`, `unsupported`) out of it.
 */
export async function postEdit(
  id: string,
  body: IntentBody,
  signal?: AbortSignal,
): Promise<EditResult> {
  const path = `/api/v1/resumes/${id}/edit`;
  const data = await apiJson<unknown>(path, {
    method: "POST",
    body: JSON.stringify(body),
    signal,
  });
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const projection = parseProjection(record.projection);
  // The source is the point of the response: adopting a half-read one would put the
  // editor out of step with the document it just changed.
  if (typeof record.hash !== "string" || typeof record.typst_source !== "string" || !projection) {
    throw new MalformedResponseError(path);
  }
  return {
    hash: record.hash,
    typstSource: record.typst_source,
    projection,
    preview: parsePreviewPages(record.preview),
  };
}

export async function compileResume(
  id: string,
  format: "svg" | "pdf",
): Promise<Blob> {
  return apiBlob(`/api/v1/resumes/${id}/compile`, {
    method: "POST",
    body: JSON.stringify({ format }),
  });
}

export async function getAtsReport(id: string): Promise<AtsReport> {
  const data = await apiJson<unknown>(`/api/v1/resumes/${id}/ats`);
  if (data && typeof data === "object" && Array.isArray((data as AtsReport).checks)) {
    return data as AtsReport;
  }
  if (Array.isArray(data)) {
    return { checks: data as AtsCheck[] };
  }
  return { checks: [] };
}

export async function exportPdf(id: string): Promise<Blob> {
  return apiBlob(`/api/v1/resumes/${id}/export`);
}

export type ShareState = {
  public: boolean;
  token: string | null;
  published_revision_id?: string | null;
  published_at?: string | null;
  unpublished_changes?: boolean;
};

export type RevisionListItem = {
  id: string;
  created_at: string;
  is_published: boolean;
};

export type RevisionDetail = RevisionListItem & {
  typst_source: string;
};

export async function getResumeShare(id: string): Promise<ShareState> {
  return apiJson<ShareState>(`/api/v1/resumes/${id}/share`);
}

export async function putResumeShare(id: string, isPublic: boolean): Promise<ShareState> {
  return apiJson<ShareState>(`/api/v1/resumes/${id}/share`, {
    method: "PUT",
    body: JSON.stringify({ public: isPublic }),
  });
}

export async function listResumeRevisions(id: string): Promise<RevisionListItem[]> {
  const data = await apiJson<unknown>(`/api/v1/resumes/${id}/revisions`);
  return Array.isArray(data) ? (data as RevisionListItem[]) : [];
}

export async function getResumeRevision(id: string, revisionId: string): Promise<RevisionDetail> {
  return apiJson<RevisionDetail>(`/api/v1/resumes/${id}/revisions/${revisionId}`);
}

export async function restoreResumeRevision(id: string, revisionId: string): Promise<Resume> {
  return asResume(
    await apiJson<unknown>(`/api/v1/resumes/${id}/revisions/${revisionId}/restore`, {
      method: "POST",
    }),
  );
}

export async function publishResume(id: string): Promise<ShareState> {
  return apiJson<ShareState>(`/api/v1/resumes/${id}/publish`, { method: "POST" });
}

export type PublicShare = { title: string; locale: string };

export async function getPublicShare(token: string): Promise<PublicShare> {
  return apiJson<PublicShare>(`/api/v1/shares/${encodeURIComponent(token)}`);
}

export async function getPublicPreviewPages(token: string): Promise<PreviewPages> {
  return parsePreviewPages(
    await apiJson<unknown>(`/api/v1/shares/${encodeURIComponent(token)}/preview`),
  );
}

export async function exportPublicPdf(token: string): Promise<Blob> {
  return apiBlob(`/api/v1/shares/${encodeURIComponent(token)}/export`);
}

export type UniverseTemplate = {
  name: string;
  version: string;
  description: string;
  universe_url: string;
  import_line: string;
  // True for the templates the server can rewrite without a chat turn at
  // all -- four of them today, the ones with a hand-written emitter. The
  // picker doesn't need to know how, only whether `switchTemplate` might
  // come back as `mode: "applied"`.
  deterministic: boolean;
  cached: boolean;
};

export function templatePreviewUrl(name: string): string {
  return `/api/v1/templates/${encodeURIComponent(name)}/preview`;
}

export async function listTemplates(): Promise<UniverseTemplate[]> {
  const data = await apiJson<unknown>("/api/v1/templates");
  if (data && typeof data === "object" && Array.isArray((data as { templates?: unknown }).templates)) {
    return (data as { templates: UniverseTemplate[] }).templates.filter(
      (row) => row && typeof row.name === "string" && typeof row.version === "string",
    );
  }
  return [];
}

/**
 * The server's two ways of carrying out a template switch. `llm` carries a
 * sentence for the chat turn that rewrites the document, and is what a
 * template with no server-side emitter still comes back as. `applied` is the
 * normal path for the four templates that have one: the server emitted and
 * compiled the document itself, so there is no chat turn to run.
 */
export type TemplateSwitchResult =
  | { mode: "llm"; prompt: string }
  | { mode: "applied"; dropped: string[]; degraded: string[]; resume: Resume };

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

export async function switchTemplate(
  resumeId: string,
  name: string,
  version: string,
): Promise<TemplateSwitchResult> {
  const data = await apiJson<unknown>(`/api/v1/resumes/${resumeId}/template`, {
    method: "POST",
    body: JSON.stringify({ name, version }),
  });
  if (data && typeof data === "object") {
    const rec = data as Record<string, unknown>;
    if (rec.mode === "llm" && typeof rec.prompt === "string") {
      return { mode: "llm", prompt: rec.prompt };
    }
    if (rec.mode === "applied" && rec.resume && typeof rec.resume === "object") {
      return {
        mode: "applied",
        dropped: asStringArray(rec.dropped),
        degraded: asStringArray(rec.degraded),
        resume: rec.resume as Resume,
      };
    }
  }
  throw new ApiError("Unexpected template switch response", 0, data);
}

/** Where the model's view of a long conversation starts. */
export type ContextCut = { dropped: number; fromMessageId: string };

export type UsageTier = "guest" | "registered" | "matching";

// Re-exported rather than redeclared: the published tier table has exactly one
// shape, and a second copy of it here is a copy that can drift. The import is
// type-only, so nothing from that server-side module reaches the browser
// bundle.
export type { UsageTierRow, UsageTiers };

// Same argument as above: the model catalogue has one shape, declared once in
// lib/usage-tiers.ts because the indexable pages fetch it on the server.
export type { ModelRow, ModelTable };

/** GET /v1/usage. Credits, never micro-USD — see the backend's UsageOut. */
export type Usage = {
  tier: UsageTier;
  /** False in development, so the UI can stay quiet rather than draw an empty meter. */
  enforced: boolean;
  /** Monday 00:00 Asia/Taipei. Both ends come from one reading of the clock. */
  period_start: string;
  reset_at: string;
  /** Null on a tier capped by a turn count instead of by cost. Exactly one side is set. */
  limit_credits: number | null;
  used_credits: number;
  remaining_credits: number | null;
  /**
   * The split behind limit_credits: the published number for this tier, plus
   * whatever this person has been granted on top of it. /v1/usage/tiers knows
   * nothing about grants, so compare against tier_credits, not limit_credits.
   */
  tier_credits: number | null;
  granted_credits: number;
  /**
   * Every grant this person has held, newest first; empty for a guest. Carries
   * no operator note and no issuer -- see UsageGrantOut on the server for why.
   */
  grants: UsageGrant[];
  turn_limit: number | null;
  turns_used: number;
  turns_remaining: number | null;
  /**
   * Which model `approx_edits_left` is quoted against: this person's current
   * choice. Sent because that figure is meaningless without it -- the same
   * balance is worth five edits on the dearest model and fifty on the
   * cheapest, so showing the number alone would be showing one that silently
   * changed meaning when they used the picker.
   */
  model: string;
  /** The number people actually read, from their own trailing cost per turn. */
  approx_edits_left: number | null;
  exhausted: boolean;
  unmeasured_rounds: number;
};

/** The structured body of a 429 from the chat endpoint. */
export type GrantStatus = "active" | "scheduled" | "expired" | "revoked";

export type UsageGrant = {
  credits: number;
  /** The enum, not prose: render it in this app's words, per locale. */
  reason: string;
  /**
   * Server-computed. "scheduled" means it starts after this week ends, not
   * later today -- the rule is overlap with the window, so a grant issued
   * mid-week is already active. Never re-derive this from the dates.
   */
  status: GrantStatus;
  starts_at: string;
  expires_at: string | null;
};

export type UsageRefusal = {
  limit: "weekly_turns" | "weekly_credits" | "burst" | "global_ceiling" | "guest_pool";
  detail: string;
  tier: UsageTier;
  reset_at: string;
  used_credits: number;
  limit_credits: number | null;
  turns_used: number;
  turn_limit: number | null;
  next_tier: { name: UsageTier; credits: number | null; turns: number | null } | null;
  /** Set when the guest pool ceiling fired: convert, do not just refuse. */
  sign_in_required?: boolean;
  /** Only the profile-build limit is hourly now; chat has no hourly cap. */
  retry_after_seconds?: number;
};

export async function fetchUsage(): Promise<Usage> {
  return apiJson<Usage>("/api/v1/usage");
}

/** Every published tier. The browser-side twin of lib/usage-tiers.ts, which
 * the indexable /usage and /pricing pages fetch on the server so a crawler
 * sees the numbers in the HTML. /plan is signed-in only and has no crawler to
 * serve, so it reads this through the same /api rewrite as everything else. */
export async function fetchUsageTierTable(): Promise<UsageTiers> {
  return apiJson<UsageTiers>("/api/v1/usage/tiers");
}

/**
 * The model catalogue, with what each one costs and whether this caller may
 * have it. Browser-side twin of lib/usage-tiers.fetchModelTable.
 *
 * One endpoint serves the editor's picker and the public cost table, so the
 * two cannot disagree about what a model costs -- the same argument the tier
 * table makes for the allowances.
 */
export async function fetchModels(): Promise<ModelTable> {
  return apiJson<ModelTable>("/api/v1/models");
}

/**
 * Record a pick. Returns the whole table, so what the picker shows as
 * selected always comes from the server that stored it rather than from
 * optimistic local state that a 400 would leave stale.
 */
export async function putSelectedModel(model: string): Promise<ModelTable> {
  return apiJson<ModelTable>("/api/v1/models/selection", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  });
}

/**
 * Pull the structured refusal out of an ApiError, or null if it is not one.
 *
 * FastAPI nests a dict detail under `detail`, and `errorMessage` has already
 * flattened the human sentence onto `err.message` — this is for the parts a
 * sentence cannot carry: which limit, when it clears, what the next tier gives.
 */
export function usageRefusalOf(err: unknown): UsageRefusal | null {
  if (!(err instanceof ApiError) || err.status !== 429) return null;
  const body = err.body as { detail?: unknown } | null;
  const detail = body?.detail;
  if (!detail || typeof detail !== "object") return null;
  const rec = detail as Record<string, unknown>;
  if (rec.error !== "usage_limit" || typeof rec.limit !== "string") return null;
  return rec as unknown as UsageRefusal;
}

export type ChatStreamEvent =
  | { type: "delta"; text: string }
  | { type: "context"; dropped: number; from_message_id: string }
  | { type: "reasoning"; text: string }
  | { type: "tool"; message: ChatMessage }
  | { type: "source"; typst_source: string; applied: boolean }
  | { type: "assistant"; message: ChatMessage }
  | { type: "tailor_created"; resume_id: string; title: string }
  | { type: "quota"; tier: UsageTier; reset_at: string; used_credits: number;
      limit_credits: number | null; turns_used: number; turn_limit: number | null;
      approx_edits_left: number | null }
  | { type: "done"; typst_source: string; applied: boolean }
  | { type: "error"; detail: string; status: number };

export type ChatSendOptions = {
  preferFullSource?: boolean;
  /**
   * Run this one turn on a named model. Normally omitted: the picker stores
   * the choice server-side, so the server already knows. Passing it switches
   * the stored preference too, which is what stops the picker and the turn
   * disagreeing about which model ran.
   */
  model?: string;
  /**
   * Set when this turn's prompt came from the template picker, so the server
   * applies the switch the caller already chose instead of re-deriving it by
   * matching the sentence's words.
   */
  template?: { name: string; version: string };
};

/**
 * Transport-only half of an SSE body: reads `body` to completion, splits the
 * decoded text on blank lines, and hands each raw block (untrimmed, as it sat
 * between two `\n\n`s) to `onBlock` in order — including the tail left over
 * after the stream closes, exactly as the final `decoder.decode()` call did
 * before this was extracted.
 *
 * Deliberately knows nothing about what a block means: `sendChat` validates
 * with `parseSseBlock` (which requires a `type` field), while the import
 * stream validates against a snapshot shape instead. Neither caller's
 * behaviour should change by sharing this loop.
 */
async function readSseBlocks(
  body: ReadableStream<Uint8Array>,
  onBlock: (block: string) => void | Promise<void>,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const block of parts) {
      await onBlock(block);
    }
  }
  buffer += decoder.decode();
  await onBlock(buffer);
}

function parseSseBlock(block: string): ChatStreamEvent | null {
  const line = block.trim();
  if (!line.startsWith("data:")) return null;
  try {
    const parsed = JSON.parse(line.slice(5).trim()) as ChatStreamEvent;
    if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export async function sendChat(
  id: string,
  message: string,
  file: File | null | undefined,
  options: ChatSendOptions | undefined,
  onEvent: (event: ChatStreamEvent) => void | Promise<void>,
): Promise<void> {
  const init: RequestInit = {
    method: "POST",
    cache: "no-store",
    headers: { Accept: "text/event-stream" },
  };
  if (file) {
    const form = new FormData();
    form.append("message", message);
    form.append("file", file, file.name);
    if (options?.preferFullSource) {
      form.append("prefer_full_source", "true");
    }
    if (options?.model) {
      form.append("model", options.model);
    }
    if (options?.template) {
      form.append("template", JSON.stringify(options.template));
    }
    init.body = form;
  } else {
    init.body = JSON.stringify({
      message,
      ...(options?.preferFullSource ? { prefer_full_source: true } : {}),
      ...(options?.model ? { model: options.model } : {}),
      ...(options?.template ? { template: options.template } : {}),
    });
  }
  const res = await apiFetch(`/api/v1/resumes/${id}/chat`, init);
  if (!res.ok) {
    const body = await parseBody(res);
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("event-stream") || !res.body) {
    throw new ApiError("Chat response was not a stream", res.status);
  }
  await readSseBlocks(res.body, async (block) => {
    const event = parseSseBlock(block);
    if (event) await onEvent(event);
  });
}

export async function getChatMessages(
  id: string,
): Promise<{ messages: ChatMessage[]; contextCut: ContextCut | null }> {
  try {
    const res = await apiFetch(`/api/v1/resumes/${id}/messages`);
    const body = await parseBody(res);
    if (!res.ok) {
      throw new ApiError(
        errorMessage(body, res.statusText || "Request failed"),
        res.status,
        body,
      );
    }
    // The body is still the whole transcript. These two headers say where the
    // model's view of it begins; absent means nothing is being left out, and a
    // proxy that strips them degrades to not drawing the marker.
    const from = res.headers.get("X-Context-From");
    const dropped = Number(res.headers.get("X-Context-Dropped"));
    return {
      messages: asMessages(body),
      contextCut: from && Number.isFinite(dropped) && dropped > 0
        ? { dropped, fromMessageId: from }
        : null,
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
      return { messages: [], contextCut: null };
    }
    throw err;
  }
}

const IMPORT_STEP_STATUSES: ImportStepStatus[] = ["pending", "active", "done", "skipped"];

function isImportSnapshot(value: unknown): value is ImportSnapshot {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  if (typeof rec.import_id !== "string") return false;
  if (rec.status !== "running" && rec.status !== "done" && rec.status !== "failed") return false;
  if (typeof rec.version !== "number") return false;
  if (typeof rec.applied !== "number") return false;
  // Optional: a page can outlive the API deploy that added it (see
  // `ImportSnapshot.source_hash`). Present-but-wrong-type is still a reject.
  if (
    rec.source_hash !== undefined &&
    rec.source_hash !== null &&
    typeof rec.source_hash !== "string"
  ) {
    return false;
  }
  if (!Array.isArray(rec.steps)) return false;
  for (const step of rec.steps) {
    if (!step || typeof step !== "object") return false;
    const s = step as Record<string, unknown>;
    if (typeof s.key !== "string" || typeof s.label !== "string") return false;
    if (!IMPORT_STEP_STATUSES.includes(s.status as ImportStepStatus)) return false;
    if (typeof s.detail !== "string" && s.detail !== null) return false;
  }
  if (typeof rec.error !== "string" && rec.error !== null) return false;
  if (typeof rec.started_at !== "string") return false;
  if (typeof rec.stale !== "boolean") return false;
  return true;
}

/** Same `data:` convention as `parseSseBlock`, validated against a snapshot shape instead of a `ChatStreamEvent`. */
function parseImportSseBlock(block: string): ImportSnapshot | null {
  const line = block.trim();
  if (!line.startsWith("data:")) return null;
  try {
    const parsed = JSON.parse(line.slice(5).trim()) as unknown;
    if (isImportSnapshot(parsed)) return parsed;
  } catch {
    return null;
  }
  return null;
}

/** POST /resumes/{id}/import. 409 if a run is already in progress, 400 if there is no upload to import. */
export async function startImport(id: string): Promise<ImportSnapshot> {
  return apiJson<ImportSnapshot>(`/api/v1/resumes/${id}/import`, { method: "POST" });
}

/** GET /resumes/{id}/import. `null` on 404 -- no import has ever been started for this resume. */
export async function getImport(id: string): Promise<ImportSnapshot | null> {
  try {
    return await apiJson<ImportSnapshot>(`/api/v1/resumes/${id}/import`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

/**
 * The body-reading half of `streamImport`, pulled out because `fetch` is not
 * mockable in this repo's test setup: tests drive this directly with a fake
 * `ReadableStream`, while `streamImport` supplies the real `res.body`.
 */
export async function streamImportFromBody(
  body: ReadableStream<Uint8Array>,
  onSnapshot: (snapshot: ImportSnapshot) => void | Promise<void>,
): Promise<void> {
  await readSseBlocks(body, async (block) => {
    const snapshot = parseImportSseBlock(block);
    if (snapshot) await onSnapshot(snapshot);
  });
}

/**
 * GET /resumes/{id}/import/stream. Emits a full snapshot immediately, then
 * one per version change, closing once status is "done" or "failed".
 */
export async function streamImport(
  id: string,
  onSnapshot: (snapshot: ImportSnapshot) => void | Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const res = await apiFetch(`/api/v1/resumes/${id}/import/stream`, {
    headers: { Accept: "text/event-stream" },
    signal,
  });
  if (!res.ok) {
    const body = await parseBody(res);
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("event-stream") || !res.body) {
    throw new ApiError("Import stream was not a stream", res.status);
  }
  await streamImportFromBody(res.body, onSnapshot);
}

/** Same `data:` convention as `parseImportSseBlock`, for the tailor pass's snapshot. */
function parseTailorRunSseBlock(block: string): TailorRunSnapshot | null {
  const line = block.trim();
  if (!line.startsWith("data:")) return null;
  try {
    const parsed = JSON.parse(line.slice(5).trim()) as unknown;
    if (isTailorRunSnapshot(parsed)) return parsed;
  } catch {
    return null;
  }
  return null;
}

/** POST /resumes/{id}/tailor-run. 409 if a pass is already running, 400 on a master. */
export async function startTailorRun(id: string): Promise<TailorRunSnapshot> {
  return apiJson<TailorRunSnapshot>(`/api/v1/resumes/${id}/tailor-run`, { method: "POST" });
}

/** GET /resumes/{id}/tailor-run. `null` on 404 -- no pass has ever been started. */
export async function getTailorRun(id: string): Promise<TailorRunSnapshot | null> {
  try {
    return await apiJson<TailorRunSnapshot>(`/api/v1/resumes/${id}/tailor-run`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

/** The body-reading half of `streamTailorRun`, split out for the same reason `streamImportFromBody` is: `fetch` is not mockable here. */
export async function streamTailorRunFromBody(
  body: ReadableStream<Uint8Array>,
  onSnapshot: (snapshot: TailorRunSnapshot) => void | Promise<void>,
): Promise<void> {
  await readSseBlocks(body, async (block) => {
    const snapshot = parseTailorRunSseBlock(block);
    if (snapshot) await onSnapshot(snapshot);
  });
}

/**
 * GET /resumes/{id}/tailor-run/stream. A full snapshot immediately, then one
 * per version change, closing on "done", "failed" -- or on `stale`, which is
 * what an API restart mid-pass leaves behind.
 */
export async function streamTailorRun(
  id: string,
  onSnapshot: (snapshot: TailorRunSnapshot) => void | Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const res = await apiFetch(`/api/v1/resumes/${id}/tailor-run/stream`, {
    headers: { Accept: "text/event-stream" },
    signal,
  });
  if (!res.ok) {
    const body = await parseBody(res);
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("event-stream") || !res.body) {
    throw new ApiError("Tailor pass stream was not a stream", res.status);
  }
  await streamTailorRunFromBody(res.body, onSnapshot);
}

export async function getMe(): Promise<AuthUser | null> {
  try {
    const data = await apiJson<unknown>("/api/v1/auth/me");
    if (!data) return null;
    if (typeof data === "object") {
      const rec = data as Record<string, unknown>;
      if (rec.user === null) return null;
      const user = (rec.user ?? rec) as AuthUser;
      if (user && (user.email || user.id)) return user;
    }
    return null;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
      return null;
    }
    throw err;
  }
}

/**
 * The account profile: six fields the person typed about themselves.
 *
 * Not the talent profile. That one lives at `/v1/me/talent-profile`, is built
 * from a resume by a model, and is deleted when the matching consent is
 * withdrawn — see `TalentProfileStatus` further down. These six are account
 * settings and survive all of that.
 */
export type Account = {
  email: string;
  picture: string | null;
  /** What Google asserted. Read-only, and shown as the display-name placeholder. */
  google_name: string | null;
  username: string | null;
  display_name: string | null;
  headline: string | null;
  location: string | null;
  website: string | null;
  bio: string | null;
};

export type AccountField =
  | "username"
  | "display_name"
  | "headline"
  | "location"
  | "website"
  | "bio";

/** Which field the server refused, and why, so the form can mark that one input. */
export type AccountFieldError = { field: AccountField; code: string };

export async function getAccount(): Promise<Account> {
  return apiJson<Account>("/api/v1/me/account");
}

/**
 * PATCH, so a form can send one field without blanking the other five.
 *
 * An explicit `null` clears a field; omitting the key leaves it alone. That
 * distinction is the reason this takes a `Partial` rather than a whole
 * `Account` — see the backend's `patch_account`.
 */
export async function patchAccount(
  updates: Partial<Record<AccountField, string | null>>,
): Promise<Account> {
  return apiJson<Account>("/api/v1/me/account", {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

/**
 * Pull the refused field out of an ApiError, or null if it is not one.
 *
 * The server sends a code rather than a sentence, because the sentence has to
 * be in the reader's locale and the three locales live in `messages/*.json`.
 */
export function accountFieldErrorOf(err: unknown): AccountFieldError | null {
  if (!(err instanceof ApiError)) return null;
  if (err.status !== 422 && err.status !== 409) return null;
  const detail = (err.body as { detail?: unknown } | null)?.detail;
  if (!detail || typeof detail !== "object") return null;
  const rec = detail as Record<string, unknown>;
  if (typeof rec.field !== "string" || typeof rec.code !== "string") return null;
  return { field: rec.field as AccountField, code: rec.code };
}

export type ConsentPurpose = "talent_introduction";

export type ConsentState = {
  consents: Partial<Record<ConsentPurpose, boolean>>;
  policy_version: string;
};

export async function getConsents(): Promise<ConsentState> {
  return apiJson("/api/v1/me/consents");
}

/** Appends a decision to the ledger; the backend never overwrites the last one. */
export async function putConsent(
  purpose: ConsentPurpose,
  granted: boolean,
): Promise<ConsentState> {
  return apiJson(`/api/v1/me/consents/${purpose}`, {
    method: "PUT",
    body: JSON.stringify({ granted }),
  });
}

export type TalentRole = {
  employer?: string | null;
  title?: string | null;
  start?: string | null;
  end?: string | null;
  highlights?: string[];
};

export type TalentEducation = {
  institution?: string | null;
  credential?: string | null;
  field?: string | null;
  end?: string | null;
};

/** Never carries contact details: there is no field for one, by design. */
export type TalentProfilePayload = {
  schema_version?: number;
  display_name?: string | null;
  headline?: string | null;
  summary?: string | null;
  years_experience?: number | null;
  locations?: string[];
  languages?: string[];
  skills?: string[];
  roles?: TalentRole[];
  education?: TalentEducation[];
};

export type TalentProfileStatus = {
  consent_granted: boolean;
  source_resume_id?: string | null;
  source_resume_title?: string | null;
  has_published_revision?: boolean;
  profile?: TalentProfilePayload | null;
  stale?: boolean;
  built_at?: string | null;
  disclosure_count?: number;
  last_disclosed_at?: string | null;
  /** Why the build this request attempted failed, if one did. Not persisted. */
  build_error?: string | null;
};

export type TalentProfileDetail = {
  profile_id: string;
  updated_at: string;
  profile: TalentProfilePayload;
};

export async function getTalentProfile(): Promise<TalentProfileStatus> {
  return apiJson("/api/v1/me/talent-profile");
}

/** null clears the choice, which also drops any profile built from it. */
export async function putTalentProfileSource(
  resumeId: string | null,
): Promise<TalentProfileStatus> {
  return apiJson("/api/v1/me/talent-profile/source", {
    method: "PUT",
    body: JSON.stringify({ resume_id: resumeId }),
  });
}

export async function refreshTalentProfile(): Promise<TalentProfileDetail> {
  return apiJson("/api/v1/me/talent-profile/refresh", { method: "POST" });
}

export async function deleteTalentProfile(): Promise<void> {
  await apiFetch("/api/v1/me/talent-profile", { method: "DELETE" });
}

/**
 * Credentials a signed-in person mints for their own AI assistant.
 *
 * `token` exists on `AgentKeyCreated` and nowhere else: the server returns it
 * from the mint call once and cannot produce it again, so the caller has to
 * show it then or lose it.
 */
export type AgentKey = {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
  /** Set once the key has been revoked. The list keeps retired keys so their
   *  action log stays readable -- revoking is when a person wants to read it. */
  revoked_at: string | null;
};

/** Whether a listed key still authenticates. The server lists retired ones. */
export function agentKeyIsLive(key: AgentKey, now: number = Date.now()): boolean {
  if (key.revoked_at) return false;
  return !key.expires_at || new Date(key.expires_at).getTime() > now;
}

export type AgentKeyCreated = AgentKey & { token: string };

/** One logged call. There are no arguments: the server stores none. */
export type AgentToolCall = {
  id: string;
  tool: string;
  resume_id: string | null;
  /** ok | refused | error | throttled */
  outcome: string;
  created_at: string;
};

export async function listAgentKeys(): Promise<AgentKey[]> {
  return apiJson<AgentKey[]>("/api/v1/me/agent-keys");
}

export async function createAgentKey(label: string): Promise<AgentKeyCreated> {
  return apiJson<AgentKeyCreated>("/api/v1/me/agent-keys", {
    method: "POST",
    body: JSON.stringify({ label }),
  });
}

export async function revokeAgentKey(id: string): Promise<void> {
  const res = await apiFetch(`/api/v1/me/agent-keys/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const body = await parseBody(res);
    throw new ApiError(errorMessage(body, res.statusText || "Request failed"), res.status, body);
  }
}

export async function listAgentKeyCalls(id: string): Promise<AgentToolCall[]> {
  return apiJson<AgentToolCall[]>(`/api/v1/me/agent-keys/${encodeURIComponent(id)}/calls`);
}

/** The server's machine-readable reason for a refused mint, e.g. `too_many_keys`. */
export function agentKeyErrorCode(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  const body = err.body as { detail?: { error?: unknown } } | null;
  const code = body?.detail?.error;
  return typeof code === "string" ? code : null;
}

export async function claimResumes(): Promise<void> {
  try {
    await apiJson("/api/v1/auth/claim", { method: "POST" });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
      return;
    }
    throw err;
  }
}

export async function logout(): Promise<void> {
  await apiJson("/api/v1/auth/logout", { method: "POST" });
}

const EDITOR_NEXT =
  /^\/editor\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function googleStartUrl(next?: string): string {
  if (
    next &&
    (next === "/admin" || next.startsWith("/admin/") || EDITOR_NEXT.test(next))
  ) {
    return `/api/v1/auth/google/start?next=${encodeURIComponent(next)}`;
  }
  return "/api/v1/auth/google/start";
}

export type AdminOwnerKind = "user" | "guest";

export type AdminHealth = {
  api: string;
  database: string;
  s3_configured: boolean;
};

export type AdminCounts = {
  users: number;
  guest_sessions: number;
  resumes: number;
  resumes_create: number;
  resumes_upload: number;
  resumes_guest: number;
  resumes_user: number;
  chat_messages_24h: number;
  chat_messages_7d: number;
  guest_rate_chat_24h: number;
  guest_rate_export_24h: number;
};

export type AdminRecentUser = {
  id: string;
  email: string;
  locale: string;
  created_at: string;
  resume_count: number;
};

export type AdminRecentResume = {
  id: string;
  title: string;
  source: string;
  import_status: string;
  owner_kind: AdminOwnerKind;
  owner_label: string;
  created_at: string;
  message_count: number;
};

export type AdminDayPoint = {
  date: string;
  users: number;
  resumes_create: number;
  resumes_upload: number;
  chats: number;
  guest_rate_chat: number;
  guest_rate_export: number;
  llm_calls: number;
  llm_input_tokens: number;
  llm_cached_tokens: number;
  llm_output_tokens: number;
  llm_reasoning_tokens: number;
  // cached / input, over the calls that reported both halves. null on a day
  // where none did, which is "not measured" rather than a 0% hit rate -- the
  // distinction the whole token telemetry exists to make.
  llm_cache_hit_rate: number | null;
  // Priced through the same function enforcement uses, so a figure here can
  // never disagree with the one someone was limited by.
  llm_cost_uusd: number;
  llm_cache_write_tokens: number;
  llm_unmeasured_calls: number;
};

export type AdminOverview = {
  health: AdminHealth;
  counts: AdminCounts;
  series: AdminDayPoint[];
  recent_users: AdminRecentUser[];
  recent_resumes: AdminRecentResume[];
};

export type AdminUserListItem = {
  id: string;
  email: string;
  locale: string;
  picture: string | null;
  created_at: string;
  resume_count: number;
  tier: string;
  credits_used: number;
  turns_used: number;
};

export type AdminUserUsage = {
  tier: string;
  credits_used: number;
  limit_credits: number | null;
  turns_used: number;
  turn_limit: number | null;
  remaining_credits: number | null;
  /**
   * The split behind limit_credits, both already folded into it. Shown to
   * explain a ceiling that is not the tier's.
   */
  tier_credits: number | null;
  granted_credits: number;
  reset_at: string;
  refusals: number;
  unmeasured_rounds: number;
  lifetime_uusd: number;
  lifetime_turns: number;
};

export type AdminUsageSubject = {
  subject_kind: string;
  subject_id: string;
  /** Users only. A guest has no email, which is the point of a guest. */
  email: string | null;
  tier: string;
  credits_used: number;
  uusd_used: number;
  turns_used: number;
  refusals: number;
  unmeasured_rounds: number;
  limit_credits: number | null;
  turn_limit: number | null;
  over_limit: boolean;
};

export type AdminUsageOverview = {
  window_start: string;
  window_end: string;
  enforced: boolean;
  credit_uusd: number;
  ceilings: { name: string; spent_uusd: number; ceiling_uusd: number | null; share: number | null }[];
  by_tier: { tier: string; subjects: number; uusd_used: number; credits_used: number; turns_used: number }[];
  top_subjects: AdminUsageSubject[];
  refusals: { tier: string; limit_kind: string; count: number }[];
  /** Counter and telemetry disagree: lost telemetry, or a path billing unmetered. */
  gaps: { subject_kind: string; subject_id: string; counter_uusd: number; llm_call_uusd: number }[];
  by_purpose: [string, number][];
};

export type AdminUserResume = {
  id: string;
  title: string;
  source: string;
  import_status: string;
  created_at: string;
  message_count: number;
};

export type AdminQuotaGrant = {
  id: string;
  credits: number;
  reason: string;
  detail: string | null;
  starts_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  issued_by: string | null;
  created_at: string;
  /**
   * Server-computed, from the same rule the person's own /v1/usage reads --
   * overlap with the week, not "valid right now", so a grant that lapsed on
   * Wednesday still covers the week it lapsed in. Never re-derive it here.
   */
  status: GrantStatus;
  active: boolean;
};

export type AdminUserPreference = {
  target_functions: string[];
  target_locations: string[];
  target_seniority: string | null;
  remote_required: boolean | null;
  activity: string;
  updated_at: string;
};

export type AdminUserDigestItem = {
  rank: number;
  track: string;
  tier: string | null;
  fit_score: number | null;
  company: string;
  job_title: string;
  job_is_active: boolean;
  /**
   * Null when the validator refused the sentence (`prose_rejected`). The
   * score still stands, so the person sees a pick with no explanation --
   * render the hole, never hide it.
   */
  reason: string | null;
  gap: string | null;
};

export type AdminUserDigest = {
  period_start: string;
  built_at: string;
  opened_at: string | null;
  status: string;
  candidate_count: number;
  items: AdminUserDigestItem[];
};

export type AdminUserSpend = {
  purpose: string;
  calls: number;
  uusd: number;
};

export type AdminUserFunnel = {
  resume_count: number;
  published_count: number;
  first_resume_at: string | null;
  latest_import_status: string | null;
  facts_built_at: string | null;
  facts_model: string | null;
  facts_build_failed_at: string | null;
  /** The SAVED row only. Null means they have never stated a preference. */
  preference: AdminUserPreference | null;
  /**
   * Why a first run would not start now, from the same function the
   * first-run endpoint refuses with. Null means one would start.
   */
  first_run_gate: string | null;
  /**
   * A claim, not a record of a run: it is released when the pass ends, so a
   * successful run leaves it null. `scores_total` is what says a run
   * happened.
   */
  first_run_claimed_at: string | null;
  first_run_running: boolean;
  scores_total: number;
  scores_by_outcome: Record<string, number>;
  scores_by_tier: Record<string, number>;
  scores_first_at: string | null;
  scores_last_at: string | null;
  digest_count: number;
  digest: AdminUserDigest | null;
  matches_seen_at: string | null;
  applications_by_status: Record<string, number>;
  spend: AdminUserSpend[];
};

export type AdminUserDetail = {
  id: string;
  email: string;
  google_sub: string;
  locale: string;
  picture: string | null;
  created_at: string;
  resumes: AdminUserResume[];
  usage: AdminUserUsage;
  /** Every grant ever issued, newest first -- lapsed and revoked included. */
  grants: AdminQuotaGrant[];
  /** Signup to scored match: the gates, the scores, and the digest. */
  funnel: AdminUserFunnel;
};

export type AdminResumeListItem = {
  id: string;
  title: string;
  source: string;
  import_status: string;
  locale: string;
  owner_kind: AdminOwnerKind;
  owner_id: string;
  owner_label: string;
  claimed_at: string | null;
  created_at: string;
  message_count: number;
};

export type AdminResumeDetail = AdminResumeListItem & {
  typst_source: string;
};

export type AdminChatMessage = {
  id: string;
  role: string;
  content: string;
  created_at: string;
};

export type AdminPage<T> = {
  items: T[];
  total: number;
};

function adminQuery(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    sp.set(key, String(value));
  }
  const text = sp.toString();
  return text ? `?${text}` : "";
}

export type AdminIngestBoardFailure = {
  source: string;
  board_slug: string | null;
  error_snippet: string | null;
};

export type AdminIngestPass = {
  run_id: string;
  started_at: string;
  finished_at: string | null;
  duration_seconds: number | null;
  sources_ok: number;
  sources_failed: number;
  fetched: number;
  upserted: number;
  expired: number;
  status: "ok" | "degraded" | "failed";
  failing_boards: AdminIngestBoardFailure[];
};

export type AdminIngestHealth = {
  freshest_last_seen_at: string | null;
  catalog_age_hours: number | null;
  fresh_job_count: number;
  stale_job_count: number;
  freshness_days: number;
  expected_interval_hours: number;
  overdue: boolean;
  last_failure_at: string | null;
};

export type AdminIngestOverview = {
  health: AdminIngestHealth;
  passes: AdminIngestPass[];
  legacy_row_count: number;
};

/**
 * One row of `job_ingest_runs`: a single board inside one pass. Roughly 77 of
 * these per catalog pass, which is why the overview folds them up and only the
 * drilldown endpoint hands them over individually.
 *
 * `source` is not always a board. `ingest_catalog` writes a row with
 * `source: "boilerplate"` and `board_slug: null` when the pre-loop boilerplate
 * refresh fails, so anything counting boards has to exclude it.
 */
export type AdminIngestRun = {
  id: string;
  source: string;
  board_slug: string | null;
  started_at: string;
  finished_at: string | null;
  status: string;
  ok_count: number;
  error_count: number;
  upserted_count: number;
  expired_count: number;
  error_snippet: string | null;
};

export type AdminIngestRunList = {
  items: AdminIngestRun[];
  limit: number;
};

export async function adminOverview(): Promise<AdminOverview> {
  return apiJson<AdminOverview>("/api/v1/admin/overview");
}

export async function adminUsers(params: {
  q?: string;
  /** "usage" orders by this window's spend, biggest first. */
  order?: "created" | "usage";
  limit?: number;
  offset?: number;
}): Promise<AdminPage<AdminUserListItem>> {
  return apiJson(`/api/v1/admin/users${adminQuery(params)}`);
}

export async function adminUsage(params: { top?: number } = {}): Promise<AdminUsageOverview> {
  return apiJson(`/api/v1/admin/usage${adminQuery(params)}`);
}

export async function adminUser(id: string): Promise<AdminUserDetail> {
  return apiJson(`/api/v1/admin/users/${id}`);
}

export async function adminIssueGrant(
  userId: string,
  payload: {
    credits: number;
    reason: string;
    detail?: string | null;
    /** ISO 8601; a bare date is read as UTC midnight. Omit for open-ended. */
    expires_at?: string | null;
  },
): Promise<AdminQuotaGrant> {
  return apiJson(`/api/v1/admin/users/${userId}/grants`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Revokes, never deletes: the grant stays in the history with revoked_at set. */
export async function adminRevokeGrant(
  userId: string,
  grantId: string,
): Promise<AdminQuotaGrant> {
  return apiJson(`/api/v1/admin/users/${userId}/grants/${grantId}`, {
    method: "DELETE",
  });
}

export async function adminResumes(params: {
  q?: string;
  owner?: string;
  source?: string;
  limit?: number;
  offset?: number;
}): Promise<AdminPage<AdminResumeListItem>> {
  return apiJson(`/api/v1/admin/resumes${adminQuery(params)}`);
}

export async function adminResume(id: string): Promise<AdminResumeDetail> {
  return apiJson(`/api/v1/admin/resumes/${id}`);
}

export async function adminResumeMessages(id: string): Promise<AdminChatMessage[]> {
  const data = await apiJson<{ items: AdminChatMessage[] }>(
    `/api/v1/admin/resumes/${id}/messages`,
  );
  return data.items;
}

export async function adminResumePreview(id: string): Promise<{ pages: string[] }> {
  return apiJson(`/api/v1/admin/resumes/${id}/preview`);
}

export async function adminResumeAts(id: string): Promise<AtsReport> {
  return apiJson(`/api/v1/admin/resumes/${id}/ats`);
}

export async function adminJobsIngest(): Promise<AdminIngestOverview> {
  return apiJson<AdminIngestOverview>("/api/v1/admin/jobs/ingest");
}

export async function adminJobsIngestPass(runId: string): Promise<AdminIngestRunList> {
  return apiJson<AdminIngestRunList>(
    `/api/v1/admin/jobs/ingest/${encodeURIComponent(runId)}`,
  );
}
