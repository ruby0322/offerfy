"use client";

import { useTranslations } from "next-intl";
import type { AdminUserFunnel } from "@/lib/api";

/**
 * Signup to scored match, for one account.
 *
 * The questions it answers are the ones support actually gets: did this
 * person get a resume we can read, did their facts build, did they save a
 * preference, were they ever scored, did a digest get built, did they open
 * it. Every one of those used to be a hand-written query against production.
 *
 * Three things it deliberately does NOT do.
 *
 * It does not compute the blocking reason. `funnel.first_run_gate` is the
 * server's answer, from the same function `POST /v1/me/matches/first-run`
 * refuses with, so this screen cannot tell an operator a different story
 * from the one the product tells the user.
 *
 * It does not read a run's history out of the claim. `first_run_claimed_at`
 * is released when the pass ends, so it is null for an account that ran
 * successfully and for one that never started. The steps row judges
 * "scored" by `scores_total`, and the claim is shown on its own line, as a
 * lock rather than as history.
 *
 * It does not hide a pick with no prose. A `prose_rejected` item is exactly
 * what the person sees as a title and a number with no explanation, so the
 * table says so in words rather than leaving a blank cell that reads as a
 * rendering bug.
 */

function stamp(value: string | null) {
  return value ? value.replace("T", " ").slice(0, 19) : null;
}

const GATE_KEYS = {
  already_scored: "funnelGate_already_scored",
  no_preference: "funnelGate_no_preference",
  activity_paused: "funnelGate_activity_paused",
  no_resume: "funnelGate_no_resume",
  budget_paused: "funnelGate_budget_paused",
} as const;

const TRACK_KEYS = {
  strong_fit: "funnelTrack_strong_fit",
  new_this_week: "funnelTrack_new_this_week",
  unranked: "funnelTrack_unranked",
} as const;

const OUTCOME_KEYS = {
  scored: "funnelOutcome_scored",
  refused: "funnelOutcome_refused",
  prose_rejected: "funnelOutcome_prose_rejected",
} as const;

type Step = { key: string; label: string; done: boolean; at: string | null; detail?: string };

function Steps({ steps }: { steps: Step[] }) {
  const t = useTranslations("admin");
  return (
    <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {steps.map((step) => (
        <li
          key={step.key}
          className={`rounded-md border p-3 ${
            step.done ? "border-border" : "border-dashed border-border/70"
          }`}
        >
          <p className="flex items-baseline gap-2 text-sm font-medium">
            <span aria-hidden className={step.done ? "text-success" : "text-muted-foreground"}>
              {step.done ? "●" : "○"}
            </span>
            {step.label}
          </p>
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {stamp(step.at) ?? (step.done ? "" : t("funnelNotYet"))}
          </p>
          {step.detail ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{step.detail}</p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function Chips({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-1.5">
      {entries.map(([label, n]) => (
        <span
          key={label}
          className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
        >
          {label} · <span className="tabular-nums text-foreground">{n}</span>
        </span>
      ))}
    </p>
  );
}

export default function UserFunnel({
  funnel,
  signupAt,
}: {
  funnel: AdminUserFunnel;
  signupAt: string;
}) {
  const t = useTranslations("admin");
  const gateKey = funnel.first_run_gate
    ? GATE_KEYS[funnel.first_run_gate as keyof typeof GATE_KEYS]
    : null;
  const pref = funnel.preference;
  const digest = funnel.digest;
  // Outcome names are a server vocabulary with one writer; anything this
  // build has no label for keeps its raw name rather than vanishing.
  const outcomes = Object.fromEntries(
    Object.entries(funnel.scores_by_outcome).map(([key, n]) => [
      key in OUTCOME_KEYS ? t(OUTCOME_KEYS[key as keyof typeof OUTCOME_KEYS]) : key,
      n,
    ]),
  );

  const steps: Step[] = [
    { key: "signup", label: t("funnelStepSignup"), done: true, at: signupAt },
    {
      key: "resume",
      label: t("funnelStepResume"),
      done: funnel.published_count > 0,
      at: funnel.first_resume_at,
      detail: t("funnelResumeCount", {
        count: funnel.resume_count,
        published: funnel.published_count,
      }),
    },
    {
      key: "facts",
      label: t("funnelStepFacts"),
      done: funnel.facts_built_at !== null,
      at: funnel.facts_built_at,
      detail: funnel.facts_model ?? undefined,
    },
    {
      key: "preference",
      label: t("funnelStepPreference"),
      done: pref !== null,
      at: pref?.updated_at ?? null,
      detail: pref
        ? [
            pref.target_seniority,
            pref.target_functions.join(" / ") || null,
            pref.target_locations.join(" / ") || null,
            pref.activity,
          ]
            .filter(Boolean)
            .join(" · ")
        : undefined,
    },
    {
      key: "scores",
      label: t("funnelStepScores"),
      done: funnel.scores_total > 0,
      at: funnel.scores_last_at,
      detail: t("funnelScoreCount", { count: funnel.scores_total }),
    },
    {
      key: "digest",
      label: t("funnelStepDigest"),
      done: digest !== null,
      at: digest?.built_at ?? null,
      detail: digest
        ? t("funnelDigestDetail", {
            items: digest.items.length,
            candidates: digest.candidate_count,
          })
        : undefined,
    },
  ];

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t("funnelTitle")}</h2>
      <Steps steps={steps} />

      {/* The blocking reason, said once and in the server's words. A run
          that would start says so too: "nothing is wrong" is an answer
          somebody opened this page to get. */}
      <p className="text-sm">
        {gateKey ? (
          <span
            className={
              funnel.first_run_gate === "already_scored"
                ? "text-muted-foreground"
                : "text-warn"
            }
          >
            {t("funnelGateBlocked", { reason: t(gateKey) })}
          </span>
        ) : (
          <span className="text-success">{t("funnelGateReady")}</span>
        )}
      </p>

      {/* A claim is a lock, not history -- see the module comment. */}
      <p className="text-xs text-muted-foreground">
        {funnel.first_run_running
          ? t("funnelClaimRunning", { at: stamp(funnel.first_run_claimed_at) ?? "" })
          : funnel.first_run_claimed_at
            ? t("funnelClaimStale", { at: stamp(funnel.first_run_claimed_at) ?? "" })
            : t("funnelClaimNone")}
        {" · "}
        {t("funnelClaimNote")}
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 rounded-md border border-border p-3">
          <p className="text-xs uppercase text-muted-foreground">{t("funnelScores")}</p>
          <p className="text-base font-semibold tabular-nums">{funnel.scores_total}</p>
          <Chips counts={outcomes} />
          <Chips counts={funnel.scores_by_tier} />
          {funnel.facts_build_failed_at ? (
            <p className="text-xs text-destructive">
              {t("funnelFactsFailed", { at: stamp(funnel.facts_build_failed_at) ?? "" })}
            </p>
          ) : null}
        </div>
        <div className="space-y-1.5 rounded-md border border-border p-3">
          <p className="text-xs uppercase text-muted-foreground">{t("funnelAfter")}</p>
          <Chips counts={funnel.applications_by_status} />
          {Object.keys(funnel.applications_by_status).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("funnelNoApplications")}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {t("funnelMatchesSeen", {
              at: stamp(funnel.matches_seen_at) ?? t("funnelNever"),
            })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("funnelDigestCount", { count: funnel.digest_count })}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">{t("funnelDigestTitle")}</h3>
        {digest === null ? (
          <p className="text-sm text-muted-foreground">{t("funnelDigestNone")}</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {t("funnelDigestMeta", {
                period: stamp(digest.period_start) ?? "",
                built: stamp(digest.built_at) ?? "",
                status: digest.status,
                candidates: digest.candidate_count,
              })}
              {" · "}
              {digest.opened_at
                ? t("funnelDigestOpened", { at: stamp(digest.opened_at) ?? "" })
                : t("funnelDigestNotOpened")}
            </p>
            {digest.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("funnelDigestEmpty")}</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 pe-3 font-medium">{t("funnelColTrack")}</th>
                    <th className="py-2 pe-3 font-medium">{t("funnelColRole")}</th>
                    <th className="py-2 pe-3 font-medium">{t("funnelColTier")}</th>
                    <th className="whitespace-nowrap py-2 pe-4 text-right font-medium">{t("funnelColScore")}</th>
                    <th className="py-2 font-medium">{t("funnelColWhy")}</th>
                  </tr>
                </thead>
                <tbody>
                  {digest.items.map((item) => (
                    <tr
                      key={`${item.track}-${item.rank}-${item.job_title}`}
                      className="border-b border-border/70 align-top"
                    >
                      <td className="whitespace-nowrap py-2 pe-3 text-xs text-muted-foreground">
                        {item.track in TRACK_KEYS
                          ? t(TRACK_KEYS[item.track as keyof typeof TRACK_KEYS])
                          : item.track}
                        {" #"}
                        {item.rank}
                      </td>
                      <td className="py-2 pe-3">
                        {item.job_title}
                        <span className="block text-xs text-muted-foreground">
                          {item.company}
                          {item.job_is_active ? "" : ` · ${t("funnelJobClosed")}`}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2 pe-3 text-xs">{item.tier ?? "—"}</td>
                      <td className="whitespace-nowrap py-2 pe-4 text-right tabular-nums">
                        {item.fit_score === null ? "—" : Math.round(item.fit_score * 100)}
                      </td>
                      <td className="py-2">
                        {item.reason ? (
                          <span>{item.reason}</span>
                        ) : (
                          /* Not a blank cell: the person sees this hole too. */
                          <span className="text-warn">{t("funnelNoReason")}</span>
                        )}
                        {item.gap ? (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {t("funnelGapLabel")} {item.gap}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">{t("funnelSpendTitle")}</h3>
        {funnel.spend.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("funnelSpendNone")}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pe-3 font-medium">{t("funnelColPurpose")}</th>
                <th className="py-2 pe-4 text-right font-medium">{t("funnelColCalls")}</th>
                <th className="py-2 text-right font-medium">{t("funnelColCost")}</th>
              </tr>
            </thead>
            <tbody>
              {funnel.spend.map((row) => (
                <tr key={row.purpose} className="border-b border-border/70">
                  <td className="py-2 pe-3">{row.purpose}</td>
                  <td className="py-2 pe-4 text-right tabular-nums">{row.calls}</td>
                  <td className="py-2 text-right tabular-nums">
                    ${(row.uusd / 1_000_000).toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
