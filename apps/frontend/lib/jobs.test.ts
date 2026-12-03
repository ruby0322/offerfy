import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  groupByDay,
  hasJobFilters,
  hasValue,
  jobFilterCount,
  jobListParams,
  JOB_LIST_DEFAULT_LIMIT,
  jobPageQuery,
  jobQueryString,
  postingDay,
  sourceLabel,
  toggleValue,
  valueList,
  type JobListItem,
} from "./jobs";

test("jobListParams carries every facet", () => {
  const params = jobListParams({ q: "backend", country: "TW", region: "apac", seniority: "senior",
    function: ["backend"], postedWithinDays: "7" });
  assert.equal(params.get("country"), "TW");
  assert.equal(params.get("region"), "apac");
  assert.equal(params.get("seniority"), "senior");
  assert.equal(params.get("function"), "backend");
  assert.equal(params.get("posted_within_days"), "7");
});

test("jobListParams omits blank facets", () => {
  const params = jobListParams({ country: "", region: undefined, seniority: undefined });
  assert.equal(params.has("country"), false);
  assert.equal(params.has("region"), false);
  assert.equal(params.has("seniority"), false);
});

test("hasJobFilters sees a facet-only query", () => {
  assert.equal(hasJobFilters({ seniority: "senior" }), true);
  assert.equal(hasJobFilters({}), false);
});

test("jobQueryString drops limit but keeps facets", () => {
  assert.equal(jobQueryString({ country: "TW" }), "?country=TW");
});

test("jobListParams sends one parameter per value, for all three lists", () => {
  const params = jobListParams({
    company: ["Stripe", "Dcard"],
    city: ["Taipei", "Hsinchu"],
    function: ["backend", "ml"],
  });
  assert.deepEqual(params.getAll("company"), ["Stripe", "Dcard"]);
  assert.deepEqual(params.getAll("city"), ["Taipei", "Hsinchu"]);
  assert.deepEqual(params.getAll("function"), ["backend", "ml"]);
});

test("jobListParams omits an empty list", () => {
  assert.equal(jobListParams({ company: [] }).has("company"), false);
  assert.equal(jobListParams({ company: ["  "] }).has("company"), false);
  assert.equal(jobListParams({ city: [], function: [] }).has("city"), false);
});

test("valueList takes every value, trims, and drops repeats case-blind", () => {
  assert.deepEqual(valueList("Stripe"), ["Stripe"]);
  assert.deepEqual(valueList(undefined), []);
  assert.deepEqual(valueList([" Stripe ", "stripe", "", "Dcard"]), ["Stripe", "Dcard"]);
});

test("toggleValue adds, then removes the same value", () => {
  assert.deepEqual(toggleValue([], "Stripe"), ["Stripe"]);
  assert.deepEqual(toggleValue(["Stripe"], "Dcard"), ["Stripe", "Dcard"]);
  // Off again whatever case the URL carried it back in.
  assert.deepEqual(toggleValue(["Stripe", "Dcard"], "stripe"), ["Dcard"]);
  assert.deepEqual(toggleValue(undefined, "Stripe"), ["Stripe"]);
  assert.equal(hasValue(["Stripe"], "stripe"), true);
  assert.equal(hasValue(["Stripe Press"], "Stripe"), false);
  // A city row toggles the same way; the helper is not employer-specific.
  assert.deepEqual(toggleValue(["Taipei"], "Hsinchu"), ["Taipei", "Hsinchu"]);
  assert.deepEqual(toggleValue(["Taipei", "Hsinchu"], "taipei"), ["Hsinchu"]);
});

test("a multi-select row of any size is one filter to clear", () => {
  assert.equal(jobFilterCount({ company: ["Stripe", "Dcard", "Appier"] }), 1);
  assert.equal(jobFilterCount({ company: [] }), 0);
  assert.equal(jobFilterCount({ company: ["Stripe"], country: "TW" }), 2);
  assert.equal(jobFilterCount({ city: ["Taipei", "Hsinchu"], function: ["ml"] }), 2);
  assert.equal(hasJobFilters({ company: ["Stripe"] }), true);
  assert.equal(hasJobFilters({ company: [] }), false);
  assert.equal(hasJobFilters({ city: ["Taipei"] }), true);
  assert.equal(hasJobFilters({ city: [], function: [] }), false);
});

test("jobPageQuery writes the URL's key names, not the API's", () => {
  // posted_within_days here would be dropped by visitorQueryFrom on the way
  // back in, which is the bug this function exists to avoid.
  assert.equal(
    jobPageQuery({ postedWithinDays: "7", country: "TW" }),
    "?country=TW&postedWithinDays=7",
  );
  assert.equal(
    jobPageQuery({ company: ["Stripe", "Dcard"] }),
    "?company=Stripe&company=Dcard",
  );
  assert.equal(jobPageQuery({ company: [] }), "");
  assert.equal(
    jobPageQuery({ city: ["Taipei", "Hsinchu"], function: ["ml"] }),
    "?city=Taipei&city=Hsinchu&function=ml",
  );
});

function stubFetch(body: unknown, calls: { url: string; init?: RequestInit }[]) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

test("saveJobPreferences sends lists, not pipe-delimited strings", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const restore = stubFetch(
    {
      target_functions: ["backend", "data"],
      target_locations: ["tw"],
      target_seniority: "senior",
      remote_required: false,
      activity: "browsing",
      updated_at: "2026-11-12T00:00:00Z",
      facts_state: "fresh",
    },
    calls,
  );
  try {
    const { saveJobPreferences } = await import("./jobs");
    await saveJobPreferences({
      target_functions: ["backend", "data"],
      target_locations: ["tw"],
      target_seniority: "senior",
      remote_required: false,
      activity: "browsing",
    });
  } finally {
    restore();
  }
  assert.equal(calls[0].url, "/api/v1/me/job-preferences");
  assert.equal(calls[0].init?.method, "PUT");
  const sent = JSON.parse(String(calls[0].init?.body));
  assert.deepEqual(sent.target_functions, ["backend", "data"]);
  assert.deepEqual(sent.target_locations, ["tw"]);
  // StrictBool server-side: a string or 0/1 here is a 422.
  assert.strictEqual(sent.remote_required, false);
});

test("fetchJobPreferences maps an absent seniority to null, not the string 'null'", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const restore = stubFetch(
    {
      target_functions: [],
      target_locations: [],
      activity: "actively_looking",
      updated_at: "2026-11-12T00:00:00Z",
      facts_state: "missing",
    },
    calls,
  );
  try {
    const { fetchJobPreferences } = await import("./jobs");
    const pref = await fetchJobPreferences();
    assert.strictEqual(pref.target_seniority, null);
    assert.strictEqual(pref.remote_required, null);
    assert.equal(pref.facts_state, "missing");
  } finally {
    restore();
  }
});

test("refreshResumeFacts surfaces a 200-with-error rather than throwing", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const restore = stubFetch({ facts_state: "missing", error: "no_source" }, calls);
  try {
    const { refreshResumeFacts } = await import("./jobs");
    const out = await refreshResumeFacts();
    assert.equal(out.error, "no_source");
    assert.equal(calls[0].init?.method, "POST");
  } finally {
    restore();
  }
});

test("saveJobPreferences keeps null as null for remote and seniority", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const restore = stubFetch({}, calls);
  try {
    const { saveJobPreferences } = await import("./jobs");
    await saveJobPreferences({
      target_functions: [],
      target_locations: [],
      target_seniority: null,
      remote_required: null,
      activity: "paused",
    });
  } finally {
    restore();
  }
  const sent = JSON.parse(String(calls[0].init?.body));
  assert.strictEqual(sent.remote_required, null);
  assert.strictEqual(sent.target_seniority, null);
  assert.ok("remote_required" in sent && "target_seniority" in sent);
});

test("remote tri-state maps to select values and back without loss", async () => {
  const { remoteToValue, valueToRemote } = await import("./jobs");
  for (const v of [true, false, null] as const) {
    assert.strictEqual(valueToRemote(remoteToValue(v)), v);
  }
  assert.equal(remoteToValue(false), "false");
  assert.strictEqual(valueToRemote(""), null);
});

// --- The daily ingest, by day ------------------------------------------------

function posting(over: Partial<JobListItem> & { id: string }): JobListItem {
  return {
    source: "greenhouse",
    company: "Acme",
    title: "Engineer",
    location: null,
    remote: null,
    apply_url: "https://example.test/apply",
    source_url: "https://example.test/job",
    posted_at: null,
    last_seen_at: "2026-11-17T06:00:00Z",
    is_active: true,
    ...over,
  };
}

test("postingDay prefers posted_at and falls back to last_seen_at", () => {
  assert.equal(
    postingDay(posting({ id: "a", posted_at: "2026-11-15T23:00:00Z" })),
    "2026-11-15",
  );
  // Most of Workday publishes "Posted Yesterday" as a phrase and no date, so
  // the day has to come from when the catalogue last confirmed the posting.
  assert.equal(postingDay(posting({ id: "b", last_seen_at: "2026-11-16T01:00:00Z" })), "2026-11-16");
  assert.equal(postingDay(posting({ id: "c", posted_at: "not a date" })), "unknown");
});

test("groupByDay puts the newest day first and keeps the API order inside a day", () => {
  const days = groupByDay([
    posting({ id: "old", posted_at: "2026-11-15T09:00:00Z" }),
    posting({ id: "new-1", posted_at: "2026-11-17T09:00:00Z" }),
    posting({ id: "new-2", posted_at: "2026-11-17T02:00:00Z" }),
  ]);
  assert.deepEqual(
    days.map((d) => d.day),
    ["2026-11-17", "2026-11-15"],
  );
  // Not re-sorted within the day: the API already ordered them, and the card
  // deck flattens this list, so a second ordering here would make the deck
  // and the rows disagree about which posting comes next.
  assert.deepEqual(days[0].items.map((j) => j.id), ["new-1", "new-2"]);
});

test("groupByDay files an undated posting under one group, ahead of the dated ones", () => {
  // Documented behaviour, not an accident: "unknown" outranks any digit in a
  // string comparison. Both the rows and the deck read this one function, so
  // the undated group leads on both or on neither.
  const days = groupByDay([
    posting({ id: "dated", posted_at: "2026-11-17T09:00:00Z" }),
    posting({ id: "undated-1", posted_at: "whenever", last_seen_at: "nope" }),
    posting({ id: "undated-2", posted_at: null, last_seen_at: "nope" }),
  ]);
  assert.deepEqual(
    days.map((d) => d.day),
    ["unknown", "2026-11-17"],
  );
  assert.deepEqual(days[0].items.map((j) => j.id), ["undated-1", "undated-2"]);
});

test("jobListParams pages by offset for the crawlable hubs", () => {
  const params = jobListParams({ company: ["Anthropic"] }, { offset: 300, limit: 100 });
  assert.equal(params.get("offset"), "300");
  assert.equal(params.get("limit"), "100");
  assert.equal(params.get("company"), "Anthropic");
});

test("jobListParams never sends offset and cursor together", () => {
  // The backend lets cursor win, and a request carrying both would silently
  // skip `offset` rows past the cursor.
  const params = jobListParams({}, { cursor: "abc", offset: 300 });
  assert.equal(params.get("cursor"), "abc");
  assert.equal(params.has("offset"), false);
});

test("jobListParams omits a zero offset", () => {
  assert.equal(jobListParams({}, { offset: 0 }).has("offset"), false);
  assert.equal(jobListParams({}).has("offset"), false);
});

test("the default list limit is what a board server-renders", () => {
  // app/sitemap.ts skips the hub pages for an employer whose postings the
  // base page already lists in full, and that judgement is this number.
  assert.equal(JOB_LIST_DEFAULT_LIMIT, 20);
  assert.equal(jobListParams({}).get("limit"), "20");
});

/**
 * Every source a board row can produce must have a label. sourceLabel falls
 * through to the raw source name, and that name is rendered to the user in
 * five places -- so a source added to ats_boards.json without a line in
 * sourceLabel ships "到 curated 投遞" on the apply button, which is exactly
 * what happened. Read from the backend's own board files rather than a list
 * copied here, so adding a board is what fails this, not remembering to
 * update a fixture. Full checkout only, same as companies.test.ts.
 */
function configuredSources(): string[] {
  const data = join(import.meta.dirname, "..", "..", "backend", "data", "ats_boards.json");
  const raw = JSON.parse(readFileSync(data, "utf8")) as { boards: { source: string }[] };
  // workday lives in its own file because its rows need host/tenant/site.
  return [...new Set([...raw.boards.map((b) => b.source), "workday"])];
}

test("every source a board can produce has a label, in every locale", () => {
  const sources = configuredSources();
  assert.ok(sources.length >= 7, `only ${sources.length} sources found — wrong path?`);
  for (const source of sources) {
    for (const locale of ["en", "zh-TW", "zh-CN"] as const) {
      const label = sourceLabel(source, locale);
      assert.notEqual(
        label,
        source,
        `${source} has no label in ${locale} — it would render as "${source}" to the user`,
      );
      assert.ok(label.length > 0, `${source} labels to an empty string in ${locale}`);
    }
  }
});

test("the employer's own sites share a label instead of repeating the company", () => {
  // "LINE · Taipei · LINE" reads as a bug; 雇主官網 answers where you apply.
  for (const source of ["curated", "line", "synology"]) {
    assert.equal(sourceLabel(source, "zh-TW"), "雇主官網");
    assert.equal(sourceLabel(source, "zh-CN"), "雇主官网");
    assert.equal(sourceLabel(source, "en"), "Employer site");
  }
  // The third-party ATS brands keep their own names.
  assert.equal(sourceLabel("greenhouse", "zh-TW"), "Greenhouse");
  assert.equal(sourceLabel("smartrecruiters", "zh-TW"), "SmartRecruiters");
  assert.equal(sourceLabel("workday", "en"), "Workday");
  // The retired source still has to render, historical rows carry it.
  assert.equal(sourceLabel("taiwanjobs", "zh-TW"), "台灣就業通");
});
