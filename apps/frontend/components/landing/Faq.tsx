import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { FAQ_LINK_HREF, splitLinkedAnswer } from "./faq-link";

/**
 * An answer as a node: plain text, unless it carries the one `<link>` pair,
 * in which case the middle becomes a link. See `faq-link.ts` for why this is
 * not `t.rich`.
 */
function answer(text: string) {
  const parts = splitLinkedAnswer(text);
  if (!parts) return text;
  return (
    <>
      {parts.before}
      <Link href={FAQ_LINK_HREF}>{parts.label}</Link>
      {parts.after}
    </>
  );
}

/**
 * The five questions someone technical asks before they will upload anything.
 *
 * `<details>` rather than a React disclosure: the browser owns the open state,
 * the keyboard behaviour and the semantics, it needs no JavaScript to work,
 * and the answers are in the HTML either way -- so they are indexed and
 * findable by in-page search even while collapsed. The first is open so the
 * pattern is obvious without a click.
 *
 * Each answer is a fact about the code, and each one is load-bearing:
 * the catalogue refresh interval (`offerfy-ingest.timer`), that edits come
 * back as a reviewable line diff (`services/edit_diff.py`), that the model is
 * the person's choice and stored on their row rather than in the browser
 * (`services/model_choice.py`, migration 022), that a tailor is a fork and
 * revisions are kept (`services/revisions.py`, which coalesces edits inside
 * 120 seconds -- hence "revision history" and not "every version"), and that
 * nothing is ever submitted *by us* on the person's behalf. Change one of
 * these in the product and this file is wrong, which is the tradeoff of
 * answering specifically instead of vaguely.
 *
 * That last one grew a second half. Offerfy still submits nothing -- no MCP
 * tool sends a form (`services/mcp_tools.py` registers fifteen -- thirteen of
 * its own plus `search_jobs` and `read_job` from `jobs_tools.catalogue_specs`
 * -- and none of them apply) -- but the person's own agent can: `search_jobs`/`read_job` hand it
 * the posting, `create_tailor` the tailored copy, and `export_resume` a
 * ten-minute signed URL to the PDF that an agent can actually fetch (commit
 * b0360f2 exists because it could not). The hero says "連結你的 Claude 自動
 * 投遞" on the strength of that, so the answer below has to carry the
 * distinction or the two contradict each other three screens apart.
 *
 * Which is why one answer holds markup, and why it is not rendered with
 * `t.rich` -- `faq-link.ts` has that story. `faq-copy.test.ts` pins that
 * exactly one answer per locale carries the tag.
 */
export default function Faq() {
  const t = useTranslations("landing.faq");
  const items = t.raw("items") as { q: string; a: string }[];
  return (
    <section className="landing-section mx-auto max-w-[72rem] px-5">
      <h2 className="landing-section-title font-display">{t("title")}</h2>
      <div className="landing-faq">
        {items.map((item, index) => (
          <details key={item.q} className="landing-faq-item" open={index === 0}>
            <summary className="landing-faq-q font-display">
              <span>{item.q}</span>
              <svg
                className="landing-faq-chevron"
                viewBox="0 0 16 16"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M4 6l4 4 4-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </summary>
            <p className="landing-faq-a">{answer(item.a)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
