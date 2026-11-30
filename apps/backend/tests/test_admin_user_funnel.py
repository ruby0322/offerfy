"""The funnel block on GET /v1/admin/users/{id}.

What this screen exists for: answering "did this person ever get a profile
and a scored match, and if not what stopped them" without a hand-written
query against production. The tests below pin the two answers that are easy
to get wrong by reading the database directly -- a released first-run claim
is not evidence that no run happened, and a pick whose prose was rejected
must come back with a null reason rather than be dropped.
"""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.models import (
    Digest,
    DigestItem,
    JobPreference,
    JobScore,
    Resume,
    ResumeFacts,
    ResumeRevision,
)
from app.services.jobs.first_run import FIRST_RUN_CLAIM_TTL

from tests.test_admin import _admin_client, _user
from tests.test_applications_service import _job

WHEN = datetime(2026, 11, 30, tzinfo=timezone.utc)


def _published_resume(db_session, user):
    resume = Resume(user_id=user.id, typst_source="= CV", source="upload")
    db_session.add(resume)
    db_session.commit()
    revision = ResumeRevision(
        resume_id=resume.id, typst_source="= CV", content_hash="c" * 64
    )
    db_session.add(revision)
    db_session.commit()
    resume.published_revision_id = revision.id
    db_session.commit()
    return resume


def _facts(db_session, user, resume):
    row = ResumeFacts(
        user_id=user.id,
        source_resume_id=resume.id,
        source_revision_id=resume.published_revision_id,
        input_hash="i" * 64,
        facts_json="{}",
        skills_text="|python|",
        search_text="python",
        built_at=WHEN,
        model="test-model",
    )
    db_session.add(row)
    db_session.commit()
    return row


def _preference(db_session, user, *, activity="actively_looking"):
    row = JobPreference(
        user_id=user.id,
        target_functions="|software|",
        target_locations="|tw|",
        target_seniority="new_grad",
        activity=activity,
    )
    db_session.add(row)
    db_session.commit()
    return row


def _score(db_session, user, job, **over):
    fields = dict(
        facts_input_hash="i" * 64,
        description_hash="d" * 64,
        model="test-model",
        tier="Good fit",
        fit_score=0.59,
        outcome="scored",
        reason="Because Python.",
        scored_at=WHEN,
    )
    fields.update(over)
    row = JobScore(user_id=user.id, job_id=job.id, **fields)
    db_session.add(row)
    db_session.commit()
    return row


def _digest_with(db_session, user, job, **item_over):
    digest = Digest(
        user_id=user.id,
        period_start=WHEN,
        built_at=WHEN,
        model="test-model",
        input_hash="h" * 64,
        status="full",
        candidate_count=26,
    )
    db_session.add(digest)
    db_session.commit()
    fields = dict(
        track="strong_fit", rank=1, tier="Good fit", fit_score=0.59,
        reason="Because Python.", gap=None,
    )
    fields.update(item_over)
    db_session.add(DigestItem(digest_id=digest.id, job_id=job.id, **fields))
    db_session.commit()
    return digest


def _funnel(client, user):
    res = client.get(f"/v1/admin/users/{user.id}")
    assert res.status_code == 200
    return res.json()["funnel"]


def test_a_fresh_account_reports_the_gate_that_blocks_it(
    client: TestClient, db_session, monkeypatch
):
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-fresh")
    out = _funnel(client, user)
    assert out["first_run_gate"] == "no_preference"
    assert out["preference"] is None
    assert out["scores_total"] == 0
    assert out["digest"] is None and out["digest_count"] == 0


def test_the_gate_is_the_one_the_first_run_endpoint_would_answer_with(
    client: TestClient, db_session, monkeypatch
):
    """The whole reason the rule was extracted: one definition, two readers.

    A preference saved but no publishable resume is the case that used to be
    guessable from the admin screen and wrong -- the row exists, so the
    account looks ready.
    """
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-gated")
    _preference(db_session, user)
    assert _funnel(client, user)["first_run_gate"] == "no_resume"


def test_a_paused_preference_shows_as_the_gate_and_keeps_its_activity(
    client: TestClient, db_session, monkeypatch
):
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-paused")
    _preference(db_session, user, activity="paused")
    out = _funnel(client, user)
    assert out["first_run_gate"] == "activity_paused"
    assert out["preference"]["activity"] == "paused"
    assert out["preference"]["target_functions"] == ["software"]
    assert out["preference"]["target_locations"] == ["tw"]


def test_a_finished_run_leaves_no_claim_and_the_scores_are_what_say_it_ran(
    client: TestClient, db_session, monkeypatch
):
    """`first_run_started_at` is released when the pass ends.

    So the claim reads NULL for an account that ran successfully and for one
    that never started, and only the output tells them apart. If this screen
    ever grows a "has run" line computed from the claim, this test is what
    should stop it.
    """
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-ran")
    resume = _published_resume(db_session, user)
    _facts(db_session, user, resume)
    _preference(db_session, user)
    _score(db_session, user, _job(db_session, "ran-1"))
    assert user.first_run_started_at is None
    out = _funnel(client, user)
    assert out["first_run_claimed_at"] is None
    assert out["first_run_running"] is False
    assert out["scores_total"] == 1
    # And the gate says there is nothing left to do, not that something failed.
    assert out["first_run_gate"] == "already_scored"


def test_a_stale_claim_is_reported_but_not_as_running(
    client: TestClient, db_session, monkeypatch
):
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-stale")
    user.first_run_started_at = (
        datetime.now(timezone.utc) - FIRST_RUN_CLAIM_TTL - timedelta(minutes=1)
    )
    db_session.commit()
    out = _funnel(client, user)
    assert out["first_run_claimed_at"] is not None
    assert out["first_run_running"] is False


def test_a_live_claim_reads_as_running(
    client: TestClient, db_session, monkeypatch
):
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-live")
    user.first_run_started_at = datetime.now(timezone.utc)
    db_session.commit()
    assert _funnel(client, user)["first_run_running"] is True


def test_scores_are_split_by_outcome_and_tier(
    client: TestClient, db_session, monkeypatch
):
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-scores")
    _score(db_session, user, _job(db_session, "s-1"))
    _score(
        db_session, user, _job(db_session, "s-2"),
        tier="Not a fit", fit_score=0.05, reason=None,
    )
    _score(
        db_session, user, _job(db_session, "s-3"),
        outcome="prose_rejected", reason=None,
    )
    out = _funnel(client, user)
    assert out["scores_total"] == 3
    assert out["scores_by_outcome"] == {"scored": 2, "prose_rejected": 1}
    assert out["scores_by_tier"] == {"Good fit": 2, "Not a fit": 1}
    assert out["scores_first_at"] is not None and out["scores_last_at"] is not None


def test_a_pick_whose_prose_was_rejected_comes_back_with_a_null_reason(
    client: TestClient, db_session, monkeypatch
):
    """The hole the operator has to be able to see.

    `record_prose(rejected=True)` leaves the score standing and the sentence
    empty, so the person's top pick renders as a title and a number with
    nothing saying why. Dropping the item here, or substituting a placeholder
    sentence, would hide exactly the thing this screen is for.
    """
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-prose")
    job = _job(db_session, "p-1")
    _score(db_session, user, job, outcome="prose_rejected", reason=None)
    _digest_with(db_session, user, job, reason=None)
    item = _funnel(client, user)["digest"]["items"][0]
    assert item["reason"] is None and item["gap"] is None
    assert item["tier"] == "Good fit" and item["fit_score"] == 0.59
    assert item["company"] == "Acme"


def test_the_digest_carries_what_the_person_was_shown(
    client: TestClient, db_session, monkeypatch
):
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-digest")
    _digest_with(db_session, user, _job(db_session, "d-1"))
    out = _funnel(client, user)["digest"]
    assert out["status"] == "full" and out["candidate_count"] == 26
    assert out["opened_at"] is None
    assert [i["rank"] for i in out["items"]] == [1]
    assert out["items"][0]["job_is_active"] is True


def test_reading_the_admin_page_does_not_stamp_the_digest_as_opened(
    client: TestClient, db_session, monkeypatch
):
    """An operator looking is not the person looking.

    `GET /v1/dashboard` stamps `opened_at` because the digest build's
    eligibility gate reads it as "they came back". If this page stamped it
    too, support traffic would keep a dormant account eligible forever.
    """
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-unopened")
    digest = _digest_with(db_session, user, _job(db_session, "u-1"))
    client.get(f"/v1/admin/users/{user.id}")
    db_session.expire_all()
    assert db_session.get(Digest, digest.id).opened_at is None


def test_spend_is_split_by_purpose_heaviest_first(
    client: TestClient, db_session, monkeypatch
):
    _admin_client(client, db_session, monkeypatch)
    user = _user(db_session, sub="sub-spend")
    from tests.test_admin import _spend_as

    _spend_as(db_session, user=user, turns=2, input_tokens=20_000)
    rows = _funnel(client, user)["spend"]
    assert rows, "a user who has spent should have at least one purpose row"
    assert [r["uusd"] for r in rows] == sorted(
        (r["uusd"] for r in rows), reverse=True
    )
    assert sum(r["calls"] for r in rows) >= 2
