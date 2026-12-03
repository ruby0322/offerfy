"""The hand-written source.

Its risk is not a parse bug -- there is nothing to parse -- it is that a row
nobody looks at again goes on being served after it stops being true. So most
of what is pinned here is about expiry, about the shipped row matching the page
it was copied from, and about the file not quietly growing into a hand-copied
board.
"""

from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from app.services.jobs.boards import load_boards
from app.services.jobs.curated import curated_path, fetch_curated
from app.services.jobs.scope import default_scope, title_in_scope

BACKEND = Path(__file__).resolve().parent.parent
SLUG = "microsoft-taiwan-campus"


def _write(tmp_path: Path, payload: str) -> Path:
    path = tmp_path / "curated_jobs.json"
    path.write_text(payload, encoding="utf-8")
    return path


def test_an_unknown_slug_reads_as_a_missing_board_not_an_empty_one():
    """None, so ingest_board records a board error. A board row pointing at a
    slug the file does not have is a config mistake, and silently ingesting
    nothing would hide it."""
    assert fetch_curated(None, "no-such-slug", "Nobody") is None


def test_the_microsoft_row_is_carried_and_scoped_in():
    jobs = fetch_curated(None, SLUG, "Microsoft")
    assert jobs is not None
    assert len(jobs) == 1
    job = jobs[0]
    assert job.source == "curated"
    assert job.source_id == f"{SLUG}:23"
    assert job.company == "Microsoft"
    # A posting the scope rules drop never reaches the catalogue, so a title
    # that reads well and scopes out would ship nothing at all.
    assert title_in_scope(job.title, default_scope())


def test_the_row_points_at_microsofts_own_page_and_its_own_form():
    """source_url is where the claim can be re-read; apply_url is where a
    student actually applies. For this programme they are different hosts, and
    collapsing them would send applicants to a marketing page."""
    job = fetch_curated(None, SLUG, "Microsoft")[0]
    assert job.source_url == "https://www.microsoft.com/taiwan/campus/active.aspx"
    assert job.apply_url == "https://forms.office.com/r/NsF08jWhUk"
    assert job.apply_url != job.source_url


def test_the_body_gives_the_application_window_rather_than_implying_it_is_open():
    """The programme is annual and the page was serving a filled cohort when
    this row was written (see the file's _verified note). The dates are the
    only thing stopping the row from reading as an open call, so they are not
    optional furniture."""
    job = fetch_curated(None, SLUG, "Microsoft")[0]
    assert "2026/05/15" in job.description_text
    assert "2026/09/01" in job.description_text
    # posted_at is the cohort's own opening date, so spotlight's recency decay
    # scores a stale posting down instead of featuring it as new.
    assert job.posted_at == datetime(2026, 4, 13, tzinfo=timezone.utc)


def test_the_description_survives_the_sanitizer_with_its_structure():
    job = fetch_curated(None, SLUG, "Microsoft")[0]
    assert "<li>" in job.description_html
    assert "<script" not in job.description_html.lower()
    # All four positions, which is the thing a reader is choosing between.
    for role in ("OAI", "MOI", "TAI", "RDI"):
        assert role in job.description_text


def test_a_closed_posting_is_dropped_so_expire_missing_deactivates_it(tmp_path):
    """The whole expiry mechanism: no edit, no deploy, no cron. The empty list
    is not an error -- it is what tells ingest_board to expire the rows."""
    path = _write(
        tmp_path,
        """{"postings": [{"slug": "s", "id": "1", "title": "Intern",
        "apply_url": "https://example.com/apply", "closes_at": "2026-05-15"}]}""",
    )
    assert fetch_curated(None, "s", "Co", today=date(2026, 5, 15), path=path) != []
    assert fetch_curated(None, "s", "Co", today=date(2026, 5, 16), path=path) == []


def test_a_row_with_no_closes_at_is_carried_until_somebody_removes_it(tmp_path):
    path = _write(
        tmp_path,
        """{"postings": [{"slug": "s", "id": "1", "title": "Intern",
        "apply_url": "https://example.com/apply", "closes_at": null}]}""",
    )
    assert len(fetch_curated(None, "s", "Co", today=date(2099, 1, 1), path=path)) == 1


def test_one_unusable_row_does_not_take_the_source_down(tmp_path):
    """Same contract as load_boards skipping a malformed board: a hand-written
    file is edited by hand, so a row missing a title or an apply url costs that
    row and nothing else."""
    path = _write(
        tmp_path,
        """{"postings": [
        {"slug": "s", "id": "1", "title": "", "apply_url": "https://example.com/a"},
        {"slug": "s", "id": "2", "title": "No url", "apply_url": ""},
        {"slug": "s", "id": "3", "title": "Fine", "apply_url": "https://example.com/c"}]}""",
    )
    jobs = fetch_curated(None, "s", "Co", path=path)
    assert [job.source_id for job in jobs] == ["s:3"]


def test_an_unparseable_date_is_none_rather_than_a_crash(tmp_path):
    path = _write(
        tmp_path,
        """{"postings": [{"slug": "s", "id": "1", "title": "Intern",
        "apply_url": "https://example.com/a", "posted_at": "last April",
        "closes_at": "whenever"}]}""",
    )
    job = fetch_curated(None, "s", "Co", path=path)[0]
    assert job.posted_at is None


def test_every_curated_board_row_has_postings_behind_it():
    """The pairing in the other direction: a board row whose slug is absent
    from the file would read as a dead board on every pass."""
    rows = [board for board in load_boards() if board.source == "curated"]
    assert rows, "the curated source has no board row"
    for board in rows:
        assert fetch_curated(None, board.slug, board.company) is not None


def test_the_file_stays_a_handful_of_postings_and_not_a_copied_board():
    """A guard on scope creep, not on size for its own sake. Scraping a board
    is the thing section 8b rules out, and copying one in by hand would be
    that with extra steps -- so the file is allowed to hold the odd posting and
    is not allowed to become an employer's catalogue."""
    import json

    rows = json.loads(curated_path().read_text(encoding="utf-8"))["postings"]
    assert len(rows) <= 10, "curated_jobs.json is turning into a board"
    per_slug: dict[str, int] = {}
    for row in rows:
        per_slug[row["slug"]] = per_slug.get(row["slug"], 0) + 1
    assert max(per_slug.values()) <= 5, "one slug is turning into a board"


@pytest.mark.parametrize("field", ["slug", "id", "title", "apply_url", "source_url"])
def test_the_shipped_rows_carry_the_fields_the_prefix_scoping_needs(field):
    import json

    for row in json.loads(curated_path().read_text(encoding="utf-8"))["postings"]:
        assert str(row.get(field) or "").strip(), f"{row.get('id')} has no {field}"


def test_ingest_board_lands_the_posting_with_its_city_facet(db_session):
    """The wiring, end to end. `_fetch` raises on an unknown source, so a
    fetcher that exists but was never added to it would pass every unit test
    above and then fail the board on the first live pass. This is also where
    the location string proves it folds: "Taipei, Taiwan" has to reach the city
    facet as Taipei, because that is the facet the jobs page filters on.
    """
    import httpx

    from app.models import Job, JobFacets
    from app.services.jobs.ingest import ingest_board
    from app.services.jobs.types import Board

    def handler(request: httpx.Request) -> httpx.Response:  # pragma: no cover
        raise AssertionError(f"the curated source must make no request, got {request.url}")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    result = ingest_board(db_session, client, Board("curated", SLUG, "Microsoft"))
    assert result.status == "ok", result.error
    assert result.upserted == 1

    row = db_session.query(Job).filter(Job.source == "curated").one()
    assert row.source_id == f"{SLUG}:23"
    assert row.company == "Microsoft"
    assert row.is_active is True
    facets = db_session.query(JobFacets).filter(JobFacets.job_id == row.id).one()
    assert facets.city == "Taipei"
    assert facets.country == "TW"
