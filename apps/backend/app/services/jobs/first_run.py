"""Why a first run would not start for one person, in one place.

`POST /v1/me/matches/first-run` has always owned this list, and the admin
user detail now shows the same answer so that "why has this account never
been scored?" can be answered without reading the code or the database. Two
copies of the rule would drift, and the copy that drifted would be the one on
the support screen -- which is the one that gets believed. So the endpoint and
the admin page call this.

**The order is load-bearing and is the endpoint's own.** `already_scored`
first, because a person who has been scored is not blocked on anything;
`no_preference` before `activity_paused`, because a paused *seed* is not a
thing (the seed has no activity the person chose); `no_resume` after both,
because answering it costs a `bundle()` read that the two cheap checks make
unnecessary; `budget_paused` last of the refusals, because it is the only one
that is nobody's fault and changes by itself.

`already_running` is deliberately NOT here. It is not a property of the
account, it is the outcome of the claim the endpoint takes immediately before
scheduling the task, and the endpoint must take that claim last -- see
`routers.matches.start_first_run`. An admin page asking "would a run start?"
wants the state of the account, and reports a live claim separately.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.jobs.build_digests import _ceiling_uusd, _over_ceiling, saved_preference
from app.models import JobScore, User
from app.services.resume_facts import bundle

# How long a claim stands before another run may take it. A first run is about
# fifteen pairs and a few seconds, so ten minutes is far longer than any real
# one and still short enough that a worker killed mid-pass does not lock the
# person out: they would otherwise sit at "0 of 15" with no way to retry, and
# the only repair would be the next sweep pass up to six hours later.
#
# This is a backstop, not the normal path: `routers.matches._run` releases the
# claim in its `finally`, so the TTL only matters when the worker died before
# getting there. It is deliberately not shortened to match a pass's real
# duration -- a slow provider must not let a second run start while the first
# is still buying pairs.
FIRST_RUN_CLAIM_TTL = timedelta(minutes=10)

# Every answer this can give, in the order it tries them. Exported so a caller
# can render a label per gate without hardcoding the list a second time.
GATES = (
    "already_scored",
    "no_preference",
    "activity_paused",
    "no_resume",
    "budget_paused",
)


def scored_count(db: Session, user: User) -> int:
    """How many postings this person has a cached judgement for."""
    return db.execute(
        select(func.count()).select_from(JobScore).where(JobScore.user_id == user.id)
    ).scalar_one()


def claim_is_live(user: User, now: datetime | None = None) -> bool:
    """Whether a first run is still working for this person.

    A claim this old is one `routers.matches._claim_first_run` would hand to
    the next caller, so reporting it as live would keep a client waiting on a
    worker that is never coming back. That is the bound on how wrong this
    answer can be: a pass whose process died is reported as running for at
    most FIRST_RUN_CLAIM_TTL, and the client's own poll limit is shorter than
    that.

    **A NULL claim means "no run in flight", not "never ran".** The claim is
    released in `_run`'s `finally`, so a successful run ends with the column
    back at NULL and is indistinguishable here from an account that never
    started one. Whether a run has ever happened is answered by its output --
    `scored_count` and the digests -- never by this.

    Compared naively on both sides because SQLite stores what it was given
    without a zone, which is the same trap `_claim_first_run` avoids by doing
    its comparison in the database.
    """
    claimed = user.first_run_started_at
    if claimed is None:
        return False
    now = datetime.now(timezone.utc) if now is None else now
    bare = (
        claimed
        if claimed.tzinfo is None
        else claimed.astimezone(timezone.utc).replace(tzinfo=None)
    )
    cutoff = (now - FIRST_RUN_CLAIM_TTL).replace(tzinfo=None)
    return bare > cutoff


def gate(db: Session, user: User, *, now: datetime | None = None) -> str | None:
    """The reason a first run would not start now, or None if one would.

    Read-only: it takes no claim and spends nothing. `now` is passed through
    to the ceiling check only, which is the one answer that moves with the
    clock.
    """
    if scored_count(db, user) > 0:
        return "already_scored"
    pref = saved_preference(db, user)
    if pref is None:
        # A seed is a guess the sweep deliberately never scores against, so a
        # person with only a seed would get a run that does nothing. Do not
        # "simplify" this to `current_or_seeded`.
        return "no_preference"
    if pref.activity == "paused":
        return "activity_paused"
    # Free to ask. build_facts would answer the same with an error, but only
    # after paying for an extraction.
    if bundle(db, user, fall_back=True) is None:
        return "no_resume"
    ceiling = _ceiling_uusd()
    if ceiling is not None and _over_ceiling(db, ceiling=ceiling, now=now):
        return "budget_paused"
    return None
