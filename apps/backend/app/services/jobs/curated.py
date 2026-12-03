"""Postings Offerfy carries by hand, because no readable board has them.

Every other source in this package reads a machine-readable contract: an ATS
API, Synology's own JSON, LINE's Gatsby page-data. This one reads
`data/curated_jobs.json` from the repo and makes no request at all.

It exists because the catalogue's two rules collide on a real case. Rule one
(AGENTS.md section 8b) is that this project does not scrape marketing HTML --
which is why Google, TSMC and MediaTek are absent and must stay absent. Rule
two is that every board row must answer live. An employer that publishes a
genuine opening on a hand-built page, with a Microsoft Forms link where an
apply endpoint would be, satisfies neither: there is nothing to parse and
nothing to probe. The choice is to carry it by hand or not carry it, and for a
posting a Taiwanese student would actually want, by hand is better.

So the trade is explicit: **a row here is as fresh as whoever last edited the
file.** Three things keep that from rotting silently.

1. **`closes_at` is the expiry a board would otherwise give us.** A posting
   past it is dropped from the fetch, so `expire_missing` deactivates it on
   that pass -- no edit, no deploy, no cron needed. It is optional, and a row
   without one is carried until somebody removes it, which is a deliberate
   choice to be made per posting rather than a default.
2. **`source_url` is where the claim came from**, so the row can be re-read
   against its source by hand. It is not necessarily the apply url: for the
   Microsoft row the source is the programme's own page and the apply url is
   the form it links to.
3. **`posted_at` is the real date the posting opened**, never the date the row
   was written. Spotlight's recency half-life is 21 days, so a stale posting
   scores itself out of the featured set instead of sitting at the top looking
   new. Backdating is the point, not an oversight.

`slug` groups postings the way a board slug does elsewhere, and `source_id` is
`{slug}:{id}` so `expire_missing`'s prefix scopes one curated set at a time --
exactly as it does for a Greenhouse token or a Synology location. One board row
per slug in `ats_boards.json`, and that row's `company` is the employer for
every posting under it, so a slug does not mix employers.
"""

from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from app.services.jobs.sanitize import sanitize_html
from app.services.jobs.types import NormalizedJob

_BACKEND_ROOT = Path(__file__).resolve().parents[3]


def curated_path() -> Path:
    return _BACKEND_ROOT / "data" / "curated_jobs.json"


def fetch_curated(
    client: httpx.Client,
    slug: str,
    company: str,
    *,
    today: date | None = None,
    path: Path | None = None,
) -> list[NormalizedJob] | None:
    """Every carried posting under `slug`. None means the slug is not in the file.

    `client` is unused and kept so the signature matches the other fetchers'
    -- `_fetch` hands every source the same client. None rather than [] for an
    unknown slug on purpose: an `ats_boards.json` row with no postings behind
    it is a config mistake, and `ingest_board` records None as a board error,
    which is where a config mistake belongs. An empty list, by contrast, is a
    real state -- every posting under the slug has closed -- and must expire
    the rows rather than raise.
    """
    rows = _rows(path or curated_path())
    mine = [row for row in rows if str(row.get("slug") or "").strip() == slug]
    if not mine:
        return None
    now = today or datetime.now(timezone.utc).date()
    out: list[NormalizedJob] = []
    for row in mine:
        job = _normalize(row, slug, company, now)
        if job is not None:
            out.append(job)
    return out


def _rows(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    rows = data.get("postings")
    return [row for row in rows if isinstance(row, dict)] if isinstance(rows, list) else []


def _normalize(
    row: dict[str, Any], slug: str, company: str, today: date
) -> NormalizedJob | None:
    posting_id = str(row.get("id") or "").strip()
    title = str(row.get("title") or "").strip()
    apply_url = str(row.get("apply_url") or "").strip()
    source_url = str(row.get("source_url") or "").strip() or apply_url
    # A row missing any of these is skipped rather than raised on, for the same
    # reason load_boards skips a malformed board: one bad hand-written row must
    # not take the whole source down.
    if not posting_id or not title or not apply_url:
        return None
    closes = _date(row.get("closes_at"))
    if closes is not None and closes < today:
        return None
    html, text = sanitize_html(str(row.get("description_html") or ""))
    location = str(row.get("location") or "").strip() or None
    remote = row.get("remote")
    return NormalizedJob(
        source="curated",
        source_id=f"{slug}:{posting_id}",
        company=company,
        title=title,
        location=location,
        remote=remote if isinstance(remote, bool) else None,
        apply_url=apply_url,
        source_url=source_url,
        description_html=html,
        description_text=text,
        posted_at=_posted_at(row.get("posted_at")),
    )


def _date(value: Any) -> date | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None


def _posted_at(value: Any) -> datetime | None:
    """A date in the file becomes midnight UTC; anything unparseable is None.

    None is a safe fallback here rather than a loss: `validThrough` falls back
    to the row's own timestamps, the same as it does for Synology, which has no
    posted date in either of its payloads.
    """
    day = _date(value)
    if day is None:
        return None
    return datetime(day.year, day.month, day.day, tzinfo=timezone.utc)
