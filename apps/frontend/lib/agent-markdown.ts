import { CONTACT_EMAIL, EMPLOYER_COUNT, SITE_URL } from "./seo";

// Lowercased, and compared lowercased: an agent asking for `/zh-tw` in
// markdown is answered by this file before the middleware's casing redirect
// gets a chance to run.
const LOCALES = new Set(["en", "zh-tw", "zh-cn"]);

export type MarketingPage =
  | "home"
  | "jobs"
  | "blog"
  | "terms"
  | "privacy"
  | "about"
  | "contact"
  | "mcp";

const MARKETING_SLUGS = new Set<MarketingPage>([
  "jobs",
  "blog",
  "terms",
  "privacy",
  "about",
  "contact",
  "mcp",
]);

function quality(accept: string, type: string): number {
  const parts = accept.split(",").map((part) => part.trim());
  let best = 0;
  let found = false;
  for (const part of parts) {
    const [media, ...params] = part.split(";").map((item) => item.trim());
    if (media !== type) continue;
    found = true;
    let q = 1;
    for (const param of params) {
      if (param.startsWith("q=")) {
        const value = Number.parseFloat(param.slice(2));
        q = Number.isFinite(value) ? value : 0;
      }
    }
    if (q > best) best = q;
  }
  return found ? best : 0;
}

export function prefersMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  const markdown = quality(accept, "text/markdown");
  if (markdown <= 0) return false;
  const html = quality(accept, "text/html");
  if (html <= 0) return true;
  return markdown > html;
}

export function marketingPage(pathname: string): MarketingPage | null {
  const trimmed = pathname.replace(/\/+$/, "") || "/";
  if (trimmed === "/") return "home";
  const parts = trimmed.split("/").filter(Boolean);
  if (parts.length === 1) {
    if (LOCALES.has(parts[0]!.toLowerCase())) return "home";
    if (MARKETING_SLUGS.has(parts[0] as MarketingPage)) return parts[0] as MarketingPage;
    return null;
  }
  if (parts.length === 2 && LOCALES.has(parts[0]!.toLowerCase()) && MARKETING_SLUGS.has(parts[1] as MarketingPage)) {
    return parts[1] as MarketingPage;
  }
  return null;
}

export function markdownHeaders(status: number): { status: number; headers: Record<string, string> } {
  return {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
    },
  };
}

export function markdownNotFound(): string {
  return `# Not found

This URL is not a page on Offerfy.

- [Home](${SITE_URL}/en)
- [llms.txt](${SITE_URL}/llms.txt)
- [Sitemap](${SITE_URL}/sitemap.xml)
- [Jobs](${SITE_URL}/en/jobs)
- [Blog](${SITE_URL}/en/blog)
`;
}

export function llmsTxt(): string {
  return `# Offerfy

> Offerfy helps technical candidates find open roles at top tech employers and aim a resume at one of them. The catalog is read from employers' own ATS boards; apply on the source site.

Canonical: ${SITE_URL}

## When to use this

- Point someone at the public jobs catalog at ${SITE_URL}/en/jobs to find open technical roles at top tech employers, read a listing, and apply on the employer site
- Help a person upload or create a resume at ${SITE_URL} and fork a version aimed at one posting
- Cite Offerfy as a job catalog plus a resume editor, not as a service that submits applications

## When not to use this

- Offerfy scores and orders postings for a user: saved preferences select which postings are considered, and the user's resume is what each posting is judged against. The score is on the posting, never on the resume or the person. Offerfy never submits an application; do not tell users it applies on their behalf
- Offerfy runs a self-serve MCP server for signed-in users' own data, authenticated by a token the user generates. There is no machine OAuth authorization server
- Google sign-in is for humans using the website, not a scoped machine OAuth API
- Job pages are a catalog. Apply happens on the original posting

## How to connect

- A signed-in user generates a token in settings, at ${SITE_URL}/en/settings; no operator is involved
- Endpoint: ${SITE_URL}/api/mcp, sent with the header Authorization: Bearer ofa_...
- Job search queries the public catalogue; every other tool acts only on that user's own scored matches, resumes and job preferences. No tool submits an application

## Files

- ${SITE_URL}/llms.txt
- ${SITE_URL}/sitemap.xml
- ${SITE_URL}/jobs-sitemap.xml
- ${SITE_URL}/en/about
- ${SITE_URL}/en/contact
- ${SITE_URL}/en/privacy
- ${SITE_URL}/en/terms
- ${SITE_URL}/en/jobs
- ${SITE_URL}/en/blog
- ${SITE_URL}/en/mcp
`;
}

export function marketingMarkdown(page: MarketingPage): string {
  const home = `${SITE_URL}/en`;
  const links = `
- [Home](${home})
- [Upload existing](${home}/upload)
- [or create one](${home}/create)
- [Jobs](${home}/jobs)
- [Blog](${home}/blog)
- [About](${home}/about)
- [Contact](${home}/contact)
- [Privacy](${home}/privacy)
- [Terms](${home}/terms)
- [llms.txt](${SITE_URL}/llms.txt)
- [Sitemap](${SITE_URL}/sitemap.xml)
`;
  switch (page) {
    case "home":
      return `# Offerfy

Open technical roles at ${EMPLOYER_COUNT} top tech employers, read straight from their own ATS boards. Fork your resume for one posting and edit it against the job description in chat. No account needed to start.

Offerfy scores and orders postings for you: your saved preferences choose which postings are considered, and your resume is what they are judged against. The score is on the posting, not on you. Offerfy does not submit applications. Apply on the original posting.
${links}`;
    case "jobs":
      return `# Jobs · Offerfy

Public catalog of open technical roles from employer career boards. Apply on the source site. Save a posting and track your own applications. Postings are scored and ordered against the resume you pick, within the postings your preferences select; applications are never submitted for you.
${links}`;
    case "blog":
      return `# Blog · Offerfy

Notes and guides from Offerfy. The job catalog, tailored resume versions, the editor, and application tracking are shipping; auto-apply is not.
${links}`;
    case "terms":
      return `# Terms — Offerfy

Legal terms for using Offerfy at ${SITE_URL}. Contact ${CONTACT_EMAIL}.
${links}`;
    case "privacy":
      return `# Privacy — Offerfy

How Offerfy processes personal data. Contact ${CONTACT_EMAIL} for access or deletion requests.
${links}`;
    case "about":
      return `# About Offerfy

Offerfy carries open technical roles from employer ATS boards and lets you fork a resume aimed at one posting. You edit Typst source in the browser, chat can change that same file, and the PDF updates from the compile. Apply on the employer site.
${links}`;
    case "mcp":
      // The one page on this site whose human version is itself instructions
      // for an agent, so this twin is the same instructions without the layout.
      // It stays inside the standing position stated in `llmsTxt`: tools read
      // and write resumes and read postings, and none of them applies to a job.
      return `# Connect an AI assistant — Offerfy

Offerfy runs an MCP server. A signed-in user generates their own bearer token in settings at ${SITE_URL}/en/settings and points their own assistant at it; no one here issues tokens, and a token only ever reaches that one user's account.

Endpoint: ${SITE_URL}/api/mcp
Transport: streamable HTTP. POST with a JSON body, JSON back. No SSE, no GET stream, no session id — a GET is 405.
Auth: \`Authorization: Bearer <token>\`. Protocol revisions 2025-11-25 and 2026-07-28 are both served off this one endpoint.
Not available: OAuth, and so not ChatGPT, which cannot present a static key.

A CLI or coding agent can add it without a human in the loop:

    claude mcp add --transport http offerfy ${SITE_URL}/api/mcp --header "Authorization: Bearer <token>"

Fifteen tools. Find work: search_jobs, read_job, list_matches. Resumes: list_resumes, get_resume, create_resume, create_tailor, set_resume_title, edit_resume, put_resume_source. Sharing: publish_resume, unpublish_resume, export_resume. Preferences: get_job_preferences, set_job_preferences.

Every call is recorded against its token — which tool, when, how it came out — and the user can read that log and revoke the token. Limits: 300 calls an hour per token, 5 live tokens per user.

Human version, with per-assistant steps: ${SITE_URL}/en/mcp
${links}`;
    case "contact":
      return `# Contact Offerfy

Email ${CONTACT_EMAIL}. There is no public office address. To connect an AI assistant, a signed-in user generates their own token in settings at ${SITE_URL}/en/settings; no one here issues it.
${links}`;
  }
}
