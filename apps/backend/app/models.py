import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    # A unique index rather than `unique=True` on the column, so that the name
    # and the kind of object match migration 020 exactly -- see the comment
    # there for why a constraint was not an option on SQLite.
    __table_args__ = (Index("uq_users_username", "username", unique=True),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    google_sub: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    locale: Mapped[str] = mapped_column(String(16), nullable=False, default="zh-TW")
    picture: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    # Google hands us a name under the scope we already request. Stored because
    # a name inferred from Typst by regex or by a model is a guess, and a wrong
    # name on a profile an employer reads is worse than no name at all.
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # --- The account profile ---------------------------------------------
    #
    # Everything below is the person's own, typed by them, and separate from
    # both the Google fields above and from TalentProfile. The distinction is
    # load-bearing in two directions:
    #
    #   * `name` above is what Google asserts and is overwritten on every
    #     login (see routers/auth.google_callback), so it cannot hold an edit.
    #     `display_name` is the editable one and wins wherever a name is shown.
    #   * TalentProfile is *derived* and exists only while the matching consent
    #     is live -- withdrawing deletes it. These columns survive that, because
    #     they are account settings rather than something we inferred and
    #     passed to an employer. Nothing here is sent to the talent API; only
    #     display_name reaches a profile, as the name on it.
    username: Mapped[str | None] = mapped_column(String(32), nullable=True)
    display_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    headline: Mapped[str | None] = mapped_column(String(120), nullable=True)
    location: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # Stored as the full URL including scheme, normalised on write. One link
    # rather than a set of named ones: a column per network ages badly, and the
    # resume already carries whichever links the person wants an employer to
    # see.
    website: Mapped[str | None] = mapped_column(String(255), nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    # When this person last looked at their matches. Replaces the browser-side
    # lib/last-visit.ts, which a cleared store or a second device silently
    # reset. NULL means "has never looked" -- deliberately no server default,
    # because a creation-time default would erase the difference between a
    # genuine first visit and a returning person with a window to report on.
    matches_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # When a first run was last claimed for this person. NULL means never.
    #
    # It exists to make the second of two concurrent first runs a no-op rather
    # than a duplicate. Both tabs see zero job_scores rows, so the "no scores
    # yet" test cannot separate them; a conditional UPDATE on this column can,
    # atomically, and across workers -- which a process-local set cannot, since
    # offerfy-api runs more than one. The design blessed the duplicate on the
    # grounds that "the loser writes the same answer", which is true on SQLite
    # and false on Postgres: the loser's first insert blocks on the winner's
    # unique key until the winner's whole pass commits, and that block is a
    # synchronous psycopg2 call on the API's event loop.
    #
    # Re-claimable after routers.matches.FIRST_RUN_CLAIM_TTL, so a run whose
    # worker died does not lock the person out for good. See
    # routers.matches._claim_first_run.
    first_run_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # When a platform-paid resume-facts build last failed for this person, or
    # NULL. The score sweep's failure memory: without it, a person whose
    # extraction persistently fails -- a provider fault, or output that will
    # not validate -- was retried on every pass, billed each time, and never
    # scored. The cache's doctrine is that a refusal is remembered so it is not
    # re-bought, and this path remembered nothing while drawing on the same
    # ceiling as the weekly digest.
    #
    # Written only by score_sweep's own rebuild (system_guard, platform
    # spend). The asked-for build, POST /v1/me/resume-facts/refresh, neither
    # reads nor writes it: a person pressing Rebuild has asked, and must not be
    # told to come back later because a cron job failed.
    facts_build_failed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Which model this person's chat turns run on. NULL means "whatever the
    # tier default is", which is the honest representation of never having
    # chosen -- a column pre-filled with today's default would freeze that
    # default for everyone who signed up before it changed.
    #
    # Validated on read, not only on write: see services.model_choice. A
    # preference that this person's tier may no longer have, or whose provider
    # lost its credential, falls back rather than failing a turn.
    chat_model: Mapped[str | None] = mapped_column(String(64), nullable=True)

    # Which resume feeds this person's talent profile. Required because kind
    # defaults to 'master' for every resume, so "the master resume" is not a
    # thing a user has one of. It lives here rather than on TalentProfile so
    # the choice survives a withdrawal, which deletes the profile.
    #
    # use_alter is mandatory: resumes.user_id already points back at this
    # table, and create_all cannot otherwise order the two.
    profile_resume_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "resumes.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_users_profile_resume_id",
        ),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    resumes: Mapped[list["Resume"]] = relationship(
        back_populates="user", foreign_keys="Resume.user_id"
    )


class GuestSession(Base):
    __tablename__ = "guest_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    locale: Mapped[str] = mapped_column(String(16), nullable=False, default="zh-TW")
    # A guest picks a model too, and it is stored here rather than in the
    # browser for the same reason the quota is: this row already exists per
    # cookie, so the server need not trust a model id a client remembered.
    # Guests are limited to the cheaper models -- see ModelSpec.min_tier, which
    # explains why that restriction is about the shape of their cap and not
    # about them.
    chat_model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    resumes: Mapped[list["Resume"]] = relationship(back_populates="guest_session")
    rate_events: Mapped[list["RateEvent"]] = relationship(back_populates="guest_session")


class Resume(Base):
    __tablename__ = "resumes"
    __table_args__ = (
        CheckConstraint(
            "(guest_session_id IS NOT NULL AND user_id IS NULL) "
            "OR (guest_session_id IS NULL AND user_id IS NOT NULL)",
            name="resume_owner_xor",
        ),
        CheckConstraint(
            "source IN ('create', 'upload')",
            name="resume_source_values",
        ),
        CheckConstraint(
            "import_status IN ('idle', 'pending', 'done', 'failed')",
            name="resume_import_status_values",
        ),
        CheckConstraint("kind IN ('master', 'tailor')", name="resume_kind_values"),
        CheckConstraint(
            "(kind = 'master' AND parent_resume_id IS NULL) "
            "OR (kind = 'tailor' AND parent_resume_id IS NOT NULL)",
            name="resume_kind_parent",
        ),
        UniqueConstraint("id", name="resumes_id_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    title: Mapped[str] = mapped_column(String(255), nullable=False, default="Untitled")
    typst_source: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    locale: Mapped[str] = mapped_column(String(16), nullable=False, default="zh-TW")
    guest_session_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("guest_sessions.id"), nullable=True
    )
    user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    upload_s3_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    import_status: Mapped[str] = mapped_column(String(16), nullable=False, default="idle")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    published_revision_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "resume_revisions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_resumes_published_revision_id",
        ),
        nullable=True,
    )
    kind: Mapped[str] = mapped_column(
        String(16), nullable=False, default="master", server_default="master"
    )
    parent_resume_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=True, index=True
    )
    forked_from_revision_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "resume_revisions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_resumes_forked_from_revision_id",
        ),
        nullable=True,
    )
    target_label: Mapped[str | None] = mapped_column(String(255), nullable=True)
    target_context: Mapped[str | None] = mapped_column(Text, nullable=True)

    guest_session: Mapped[GuestSession | None] = relationship(back_populates="resumes")
    # foreign_keys is explicit on both sides: users.profile_resume_id is a
    # second path between these two tables, so the owner join is ambiguous
    # without it.
    user: Mapped[User | None] = relationship(
        back_populates="resumes", foreign_keys="Resume.user_id"
    )
    messages: Mapped[list["ChatMessage"]] = relationship(
        back_populates="resume", cascade="all, delete-orphan"
    )
    share: Mapped["ResumeShare | None"] = relationship(
        back_populates="resume", uselist=False, cascade="all, delete-orphan"
    )
    revisions: Mapped[list["ResumeRevision"]] = relationship(
        back_populates="resume",
        cascade="all, delete-orphan",
        foreign_keys="ResumeRevision.resume_id",
    )
    published_revision: Mapped["ResumeRevision | None"] = relationship(
        foreign_keys=[published_revision_id],
        post_update=True,
        uselist=False,
    )
    parent: Mapped["Resume | None"] = relationship(
        remote_side="Resume.id",
        back_populates="tailors",
        foreign_keys=[parent_resume_id],
    )
    tailors: Mapped[list["Resume"]] = relationship(
        back_populates="parent",
        cascade="all, delete-orphan",
        foreign_keys="Resume.parent_resume_id",
        order_by="Resume.created_at",
    )
    memory_items: Mapped[list["MemoryItem"]] = relationship(
        back_populates="master",
        cascade="all, delete-orphan",
        foreign_keys="MemoryItem.master_resume_id",
    )
    imports: Mapped[list["ResumeImport"]] = relationship(
        back_populates="resume", cascade="all, delete-orphan"
    )


class ResumeRevision(Base):
    __tablename__ = "resume_revisions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    resume_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("resumes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    typst_source: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    resume: Mapped["Resume"] = relationship(
        back_populates="revisions",
        foreign_keys=[resume_id],
    )


class ResumeShare(Base):
    __tablename__ = "resume_shares"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    resume_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("resumes.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    token: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    resume: Mapped[Resume] = relationship(back_populates="share")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    # Indexed because every read of this table filters on it and nothing else:
    # `chat.list_messages` for a transcript, `chat._history` for the model's
    # window, and `tailor_run.snapshot`'s COUNT, which a live tailor pass runs
    # once per 0.4s poll tick. Postgres does not index a foreign key on its
    # own, so this was a sequential scan over every message on the platform
    # for every one of those -- and the table carries whole tool traces
    # (one production resume held 1.44M characters of them), so it is the
    # rows' size rather than their count that made it worth paying for.
    resume_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("resumes.id"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    resume: Mapped[Resume] = relationship(back_populates="messages")


class MemoryItem(Base):
    __tablename__ = "memory_items"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'accepted', 'dismissed')",
            name="memory_status_values",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    master_resume_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_resume_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True
    )
    text: Mapped[str] = mapped_column(String(280), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    master: Mapped[Resume] = relationship(
        back_populates="memory_items", foreign_keys=[master_resume_id]
    )


class RateEvent(Base):
    __tablename__ = "rate_events"
    __table_args__ = (
        CheckConstraint("kind IN ('chat', 'export')", name="rate_event_kind_values"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    guest_session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("guest_sessions.id"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    guest_session: Mapped[GuestSession] = relationship(back_populates="rate_events")


# Must stay in step with app.services.jobs.types.JOB_SOURCES and with the
# job_source_values check constraint below -- test_jobs_sources.py pins all
# three together. This tuple sat at four values for two providers' worth of
# drift (smartrecruiters and workday were both missing) precisely because
# nothing compared it to anything.
JOB_SOURCES = (
    "greenhouse",
    "lever",
    "ashby",
    "smartrecruiters",
    "workday",
    "synology",
    "line",
    "curated",
    # Retired, but historical rows still carry it: narrowing this or the check
    # constraint would fail against them.
    "taiwanjobs",
)


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(
            # Derived from JOB_SOURCES rather than spelled out again, so the
            # two cannot drift the way the tuple above once did.
            "source IN (" + ", ".join(f"'{s}'" for s in JOB_SOURCES) + ")",
            name="job_source_values",
        ),
        UniqueConstraint("source", "source_id", name="jobs_source_source_id_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    source_id: Mapped[str] = mapped_column(String(255), nullable=False)
    company: Mapped[str] = mapped_column(String(255), nullable=False)
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    location: Mapped[str | None] = mapped_column(String(512), nullable=True)
    remote: Mapped[bool | None] = mapped_column(nullable=True)
    apply_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    source_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    description_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    description_html: Mapped[str] = mapped_column(Text, nullable=False, default="")
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    first_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    is_active: Mapped[bool] = mapped_column(nullable=False, default=True)
    spotlight_score: Mapped[float] = mapped_column(nullable=False, default=0.0)


class JobFacets(Base):
    """Facets derived from one job's title/description/location, for filters.

    Derived state, not a second source of truth -- same reasoning
    TalentProfile and ResumeContent carry above: this is a separate table
    rather than six more columns on Job because the whole row can be
    dropped and rebuilt from Job's own columns at any time, by
    app.services.jobs.enrich.enrich_jobs, with nothing lost. Keeping it
    off Job also means a schema change here never touches the
    hot-path columns the ingest pipeline writes on every run.

    Primary-keyed on job_id rather than its own id: a job has at most one
    facets row, and FK ondelete="CASCADE" means a deleted job never leaves
    an orphan behind.

    seniority and function are NOT NULL -- "unknown" and "other" are real,
    meaningful members of their vocabularies (see enrich.py's module
    docstring), not the absence of a value, so a posting whose title and
    description name neither still gets a row instead of being skipped.
    country/region/city stay nullable because location_facets truly has
    nothing to report for some postings.

    description_hash is enrich_jobs' gate: a posting is re-derived once per
    distinct *stripped* description (description_text with the company's
    boilerplate sentences excised in place, original case kept), not once per
    ingest pass, so a six-hourly ingest that re-fetches an unchanged posting
    costs no re-derivation. Because the input is the stripped text, a change
    to a company's boilerplate re-derives its postings with no force. Case is
    not folded out of the hash input, so an edit to a description's letter
    case alone does move the hash -- see description_hash in enrich.py for
    why that is the cheaper trade.
    """

    __tablename__ = "job_facets"

    job_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("jobs.id", ondelete="CASCADE"),
        primary_key=True,
    )
    country: Mapped[str | None] = mapped_column(String(2), nullable=True, index=True)
    region: Mapped[str | None] = mapped_column(String(32), nullable=True)
    city: Mapped[str | None] = mapped_column(String(255), nullable=True)
    seniority: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    function: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    description_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    enriched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class CompanyBoilerplate(Base):
    """The sentences that recur across most of one company's job postings.

    Derived state, rebuildable from the jobs table at any time, same as
    JobFacets above. Written by the boilerplate pass that strips per-company
    mission statements out of descriptions before facet matching, so a
    paragraph every posting from one employer shares cannot decide a
    posting's function.

    Keyed on the free-text company string rather than on a board or source:
    boilerplate is a property of the employer's ad template, not of the
    board that carried it. One employer can appear on two boards (Anduril on
    greenhouse, Micron on workday) whose postings share the same mission
    paragraph; keying per board would detect it twice and could return two
    answers for one employer.

    sentence_hashes is Text holding a JSON array of hex digests, not
    JSON/JSONB, for the same reason as TalentProfile.profile_json: nothing
    queries inside the blob, and the array is read and replaced whole.
    Storing hashes rather than sentence text keeps the row small and stops
    another employer's posting prose from sitting in this table.

    computed_at means LAST RECOMPUTED, not last changed: recompute_boilerplate
    stamps it on every row that clears BOILERPLATE_MIN_POSTINGS, whether or
    not that company's hash set moved. It answers "how fresh is this
    detection", never "when did this employer last edit its mission
    statement". posting_count is the corpus that produced this array, for the
    same diagnostic purpose.
    """

    __tablename__ = "company_boilerplate"

    company: Mapped[str] = mapped_column(String(255), primary_key=True)
    # Text, not JSON: same idiom as TalentProfile.profile_json -- the array is
    # read and replaced as one unit, never queried element by element.
    sentence_hashes: Mapped[str] = mapped_column(Text, nullable=False)
    posting_count: Mapped[int] = mapped_column(nullable=False)
    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class JobIngestRun(Base):
    __tablename__ = "job_ingest_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    # One id shared by every row of a single ingest pass. Nullable because rows
    # written before migration 014 predate the concept; the admin ingest view
    # skips those rather than inventing a pass for them.
    run_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    board_slug: Mapped[str | None] = mapped_column(String(255), nullable=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ok_count: Mapped[int] = mapped_column(nullable=False, default=0)
    error_count: Mapped[int] = mapped_column(nullable=False, default=0)
    upserted_count: Mapped[int] = mapped_column(nullable=False, default=0)
    expired_count: Mapped[int] = mapped_column(nullable=False, default=0)
    error_snippet: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="ok")


# 'import' is deliberately its own purpose rather than hiding inside the chat
# total, for the same reason the compile-repair loop bills as 'repair': an
# import spends real provider tokens on work the person did not type, and the
# admin overview's by-purpose breakdown is where that has to be visible.
#
# 'extract' is the same story for app.services.resume_content.extract_content:
# a resume_contents snapshot is derived state built by its own model call, and
# it happens once per drift rather than once per switch, so its cost needs to
# be visible as its own line rather than folded into another purpose.
# 'match' and 'digest' are the weekly digest's two calls -- the /v1/decisions
# scoring pass and the prose pass. They are here because their counters are
# not: usage_counters moved for both from the day they shipped while llm_calls
# could not admit them, so app.services.usage.reconcile saw a counter with no
# telemetry behind it and reported a gap on the admin overview for that window
# forever. A gap that is always there is an alarm nobody can read, which is
# the one thing the reconciliation must not become.
LLM_CALL_PURPOSES = (
    "chat", "repair", "vision", "profile", "import", "extract", "match", "digest",
)


class LlmCall(Base):
    """One model call, with what it billed.

    Written from the chat router, never from the service that makes the call:
    `aiter_llm_turn` has no Session and keeps it that way. A row is inserted per
    round even when the provider reports no usage at all, because
    OPENAI_BASE_URL may be a proxy that omits it -- and knowing the spend is
    unmeasurable is itself the measurement.
    """

    __tablename__ = "llm_calls"
    __table_args__ = (
        CheckConstraint(
            "purpose IN ('chat', 'repair', 'vision', 'profile', 'import', "
            "'extract', 'match', 'digest')",
            name="llm_call_purpose_values",
        ),
        # Not an XOR: a row whose subject has been erased has neither, the same
        # case ConsentEvent documents for its own two subject columns. Only both
        # at once is nonsense.
        CheckConstraint(
            "NOT (user_id IS NOT NULL AND guest_session_id IS NOT NULL)",
            name="llm_call_subject_not_both",
        ),
        # app.services.usage filters on (subject, created_at) together on every
        # chat turn, so the composite is the index that matters; it also covers
        # the leading column, which is why neither has index=True of its own.
        Index("ix_llm_calls_user_window", "user_id", "created_at"),
        Index("ix_llm_calls_guest_window", "guest_session_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )
    resume_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True
    )
    # Who the spend belongs to, copied in at write time rather than reached
    # through resume_id -- the same denormalisation DisclosureEvent makes for
    # recipient_label, and for the same reason: the row has to still answer the
    # question after the thing it pointed at has moved or gone. Here there are
    # two concrete ways it moves, and both of them reset a cost quota:
    #
    #   (a) resume_id is ON DELETE SET NULL, and deleting a resume is a
    #       supported one-click action. Spend joined through it disappears.
    #   (b) /v1/auth/claim sets resume.user_id and clears guest_session_id, so
    #       every round a guest already spent would retroactively join to the
    #       account they just signed up with -- charging a new account for the
    #       trial it converted from.
    #
    # Written by the chat router and the profile builder; nullable because a
    # subject can be erased, and SET NULL so erasing one leaves the spend
    # recorded with no owner.
    #
    # Both FKs are named, and the names must equal migration 014's. Postgres
    # auto-names an unnamed one `llm_calls_user_id_fkey` while the migration
    # writes `fk_llm_calls_user_id`, and ensure_schema() builds this table from
    # these models in production -- so leaving them unnamed means a later
    # drop_constraint finds nothing on exactly the databases that were never
    # migrated. Same trap TalentProfile.__table_args__ already documents;
    # caught here by diffing `\d llm_calls` between a migrated database and a
    # create_all one.
    user_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL", name="fk_llm_calls_user_id"),
        nullable=True,
    )
    guest_session_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "guest_sessions.id",
            ondelete="SET NULL",
            name="fk_llm_calls_guest_session_id",
        ),
        nullable=True,
    )
    purpose: Mapped[str] = mapped_column(String(16), nullable=False)
    model: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    # 0-based round within one turn. The repair loop restarts the count, so a
    # round_index only means something alongside its purpose.
    round_index: Mapped[int] = mapped_column(nullable=False, default=0)
    prefer_full_source: Mapped[bool] = mapped_column(nullable=False, default=False)
    # Nullable on purpose: a proxy may report part of the usage block, or none.
    input_tokens: Mapped[int | None] = mapped_column(nullable=True)
    cached_tokens: Mapped[int | None] = mapped_column(nullable=True)
    output_tokens: Mapped[int | None] = mapped_column(nullable=True)
    reasoning_tokens: Mapped[int | None] = mapped_column(nullable=True)
    # Billed separately, at 1.25x the uncached input rate on gpt-5.6-terra (the
    # 30m TTL; 12h is 2.5x). Unlike cached_tokens and reasoning_tokens this is
    # NOT a subset of anything else in this row -- it is its own charge on top
    # of the read, and it measured 20-45% of a turn. Nullable like its
    # siblings: a proxy may not report it.
    cache_write_tokens: Mapped[int | None] = mapped_column(nullable=True)
    # Length of the Typst source entering this round, to correlate cost with
    # document size.
    source_chars: Mapped[int] = mapped_column(nullable=False, default=0)
    # What this round cost, in micro-USD, priced at the rates in force when it
    # ran. Written by whoever writes the row; never recomputed.
    #
    # The token columns above are the *evidence*; this is the *invoice*. They
    # have to be separate because a price list changes and a token count does
    # not: re-pricing history at today's rates made `usage.reconcile` report a
    # gap for every row on a model whose price had been corrected, which is a
    # false alarm on the one signal that catches genuinely unmetered spend.
    #
    # NULL means a row written before this column existed. `round_cost_uusd`
    # falls back to pricing it live, which is the old behaviour and the best
    # that can be done for a cost nobody recorded -- it is deliberately not
    # backfilled, because a backfill would be exactly the retroactive pricing
    # this column exists to stop.
    cost_uusd: Mapped[int | None] = mapped_column(nullable=True)


USAGE_SUBJECT_KINDS = ("user", "guest", "network")


class UsageCounter(Base):
    """One subject's spend inside one weekly window. The quota's source of truth.

    Separate from LlmCall on purpose, and the reason is durability rather than
    shape. `_persist_usage` in the chat router is wrapped in try/except by
    design -- telemetry may be lost, the work may not -- which was right while
    LlmCall was only telemetry and became a contradiction the moment a budget
    read from it: a lost telemetry row would be a free turn. So LlmCall keeps
    its best-effort writes and its per-round detail for admin and cost
    analysis, and this table carries the number the limit is enforced against.

    The two are reconciled rather than trusted. A persistent gap means either
    telemetry was lost or something billed without going through the meter --
    the second being the failure a context-manager seam cannot rule out by
    construction, so it has to be observable instead.

    Incremented with a single atomic INSERT .. ON CONFLICT DO UPDATE ..
    RETURNING through app.services.metering, which is the only writer. The
    RETURNING is not decoration: enforcement used to read-then-decide with no
    lock, so two concurrent turns could each see the last credit.

    No foreign key on subject_id, for three reasons: a counter has to outlive
    an erased subject (the spend happened), it is pruned on its own schedule
    rather than with the subject, and 'network' subjects -- the guest IP HMAC
    that stops a cookie reset from minting a fresh allowance -- have no table
    to point at.

    'system' is a fourth kind, added in 034: work no HTTP caller is waiting on
    (the nightly profile refresh, the weekly digest) billed with the person's
    id but NOT against their allowance, because they did not ask for it. Only
    metering.system_guard writes it; `balance` reads kind='user' and so never
    sees it, while `window_totals` sums every kind and so always does.

    Weekly only. The hourly burst guard still counts LlmCall rows: a per-week
    counter cannot answer "turns in the last hour", and burst is an abuse guard
    rather than an allowance, so best-effort is the right durability for it.
    Do not try to unify them.
    """

    __tablename__ = "usage_counters"
    __table_args__ = (
        CheckConstraint(
            "subject_kind IN ('user', 'guest', 'network', 'system')",
            name="usage_counter_subject_kinds",
        ),
        CheckConstraint(
            "uusd >= 0 AND turns >= 0 AND unmeasured >= 0",
            name="usage_counter_non_negative",
        ),
        # The ceilings sum every subject for one window, so the window leads.
        # The primary key already serves the per-subject lookup. Must match
        # migration 015 by name: ensure_schema() builds this from here.
        Index("ix_usage_counters_window", "window_start", "subject_kind"),
    )

    # Composite natural key. No surrogate id: the UPSERT conflict target *is*
    # the identity, and a surrogate would let the same subject-window exist
    # twice.
    subject_kind: Mapped[str] = mapped_column(String(16), primary_key=True)
    # 36 for a uuid subject, shorter for a truncated network HMAC.
    subject_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    # Monday 00:00 Asia/Taipei, stored as UTC. Derived from the clock by
    # app.services.usage.window_start -- never written by a scheduled job.
    window_start: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), primary_key=True
    )

    uusd: Mapped[int] = mapped_column(nullable=False, default=0, server_default="0")
    # Chat turns started. Counted here rather than re-derived because the count
    # is what caps a guest, and it must be as durable as the cost side.
    turns: Mapped[int] = mapped_column(nullable=False, default=0, server_default="0")
    # Rounds the provider reported no usage for, charged at a fallback. Carried
    # so the meter can say when it is guessing.
    unmeasured: Mapped[int] = mapped_column(
        nullable=False, default=0, server_default="0"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


USAGE_LIMIT_KINDS = (
    "weekly_turns",
    "weekly_credits",
    "burst",
    "global_ceiling",
    "guest_pool",
)


class UsageRefusal(Base):
    """One time we told someone no, and which limit said so.

    Append-only, like ConsentEvent and DisclosureEvent. Nothing was written
    when a request was refused before this table, which left the only questions
    that matter for sizing the tiers unanswerable:

      - How often does a guest reach the wall? Is four edits the right number?
      - Does a signed-in person reach 20 credits? **This one decides whether a
        promise in the Terms is true.** The matching bonus is lawfully a
        thank-you only while the signed-in tier is independently sufficient,
        and that claim currently rests on an estimate of how many edits
        polishing a page takes. If registered users are hitting the wall, the
        claim is false and the tiers have to change.
      - Which limit fires most? Each of the five implies a different fix.
      - Is the hourly burst cap catching honest use? 15 an hour was a guess.

    This is the one table in the usage work that exists purely to watch people
    rather than to serve them, so it is kept to the minimum that answers those
    questions: no message content, no resume content, no IP, no user agent. It
    is named in the privacy policy and deleted after 90 days.

    Deliberately NOT a per-person conversion funnel. "Did this guest sign in
    after hitting the wall" would need a stored link from a guest session to
    the account it became, and /v1/auth/claim destroys that link on purpose --
    it nulls resumes.guest_session_id and records consent against the user
    alone. Rebuilding it would mean adding personal-data linkage for an
    analytics question. The rate of guest refusals against the rate of claims
    over the same days answers it well enough to size a tier, and costs
    nothing.

    No foreign key on subject_id, for the reasons UsageCounter gives: it has to
    outlive an erased subject, it is pruned on its own schedule, and a
    'network' subject has no table to point at.
    """

    __tablename__ = "usage_refusals"
    __table_args__ = (
        CheckConstraint(
            "subject_kind IN ('user', 'guest', 'network')",
            name="usage_refusal_subject_kinds",
        ),
        CheckConstraint(
            "limit_kind IN ('weekly_turns', 'weekly_credits', 'burst', "
            "'global_ceiling', 'guest_pool')",
            name="usage_refusal_limit_kinds",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )
    subject_kind: Mapped[str] = mapped_column(String(16), nullable=False)
    subject_id: Mapped[str] = mapped_column(String(64), nullable=False)
    tier: Mapped[str] = mapped_column(String(16), nullable=False)
    limit_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    purpose: Mapped[str] = mapped_column(String(16), nullable=False)
    # What they had spent when they were refused, so a refusal can be read
    # without joining back to a counter that has since moved on or been pruned.
    used_uusd: Mapped[int] = mapped_column(nullable=False, default=0)
    turns_used: Mapped[int] = mapped_column(nullable=False, default=0)


GRANT_REASONS = ("manual", "compensation", "beta", "staff", "promotion")


class QuotaGrant(Base):
    """Extra weekly credits for one user, on top of their tier's ceiling.

    Why a table when the ceiling is a code constant: services.usage.TIERS is
    right for a *published* allowance -- /v1/usage/tiers serves it, so the
    public page cannot drift from the enforced number -- and wrong for a
    *per-person* one. Raising one person's allowance before this table meant
    editing TIERS and redeploying, which moves everyone in that tier.

    Additive, never a replacement. A grant raises a ceiling; it cannot lower
    one and cannot set one. So a tier change still reaches everyone it should,
    and no grant can quietly become the real limit -- which is also why there
    is no `credits` override column on User.

    Credits, not turns. Only the guest tier is turn-capped, and grants are
    user-only: a guest can mint a fresh cookie, which is the farming vector the
    'network' subject kind in UsageCounter exists to stop. A guest grant would
    hand that vector a lever. The two rules agree by construction rather than
    by coincidence -- the guest tier is also the only one with credits=None,
    where a grant is arithmetically a no-op.

    Weekly and recurring: an active grant raises the ceiling in every window it
    covers. There is deliberately no one-off pool. A pool spanning windows
    cannot be derived from UsageCounter, which resets every Monday, so it would
    need either its own draw ledger inside metering's atomic path or a
    reconstruction of past weekly ceilings -- and past ceilings are unknowable
    once consent has changed, because services.usage.tier_of derives the tier
    from the *current* answer. If a one-off is ever needed it is an additive
    change here, not a reinterpretation of these rows.

    No consumed or remaining column, for the reason tier_of gives: nothing
    about the quota is written back, it is derived. The window counter already
    *is* the consumption, so a weekly grant needs no state beyond its validity.
    """

    __tablename__ = "quota_grants"
    __table_args__ = (
        CheckConstraint("credits > 0", name="quota_grant_credits_positive"),
        CheckConstraint(
            "expires_at IS NULL OR expires_at > starts_at",
            name="quota_grant_interval",
        ),
        CheckConstraint(
            "reason IN ('manual', 'compensation', 'beta', 'staff', 'promotion')",
            name="quota_grant_reasons",
        ),
        # Every read is "this user's grants", and there are a handful per user,
        # so a plain index rather than one partial on revoked_at: ensure_schema()
        # builds this table for SQLite in the tests, where a partial index would
        # not go. Must match migration 021 by name.
        Index("ix_quota_grants_user", "user_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    # A real foreign key, unlike sibling UsageCounter -- none of the three
    # reasons it gives for omitting one apply. A grant is an entitlement rather
    # than a record of something that happened, it is meaningless once the user
    # is gone, and it has no subject kind that lacks a table to point at.
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE", name="fk_quota_grants_user_id"),
        nullable=False,
    )
    # Credits, matching Tier.credits, rather than uusd. CREDIT_UUSD is a
    # promise; converting once in services.usage.balance keeps a grant
    # denominated in the same unit the tier is published in.
    credits: Mapped[int] = mapped_column(nullable=False)

    starts_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    # NULL means open-ended: a staff or beta grant that lasts until revoked.
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Soft, like the consent ledger: a grant that was taken away still
    # happened, and "why did their ceiling drop on Tuesday" has to stay
    # answerable after the fact.
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    reason: Mapped[str] = mapped_column(String(32), nullable=False)
    detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Which admin issued it. SET NULL rather than CASCADE: deleting the issuer
    # must not delete the recipient's allowance.
    issued_by_user_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "users.id", ondelete="SET NULL", name="fk_quota_grants_issued_by"
        ),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


CONSENT_PURPOSES = ("service", "talent_introduction")
CONSENT_ACTIONS = ("granted", "withdrawn")


class ConsentEvent(Base):
    """One consent decision, as the person it belongs to made it.

    Append-only. A withdrawal is a new row with action='withdrawn', never an
    UPDATE or a DELETE, because the question we have to be able to answer is
    not "do they agree now" but "what did they agree to, when, and in which
    language". Current state is the latest row per (subject, purpose) -- read
    it through app.services.consent, never by querying this table directly.

    There is deliberately no hash of the text they saw. The policy lives in the
    frontend's message files, which this container cannot read, so storing one
    would mean keeping a second copy of every version here. policy_version
    plus the git history of messages/*.json answers the same question.

    guest_session_id exists but is never written today: a guest sees no legal
    notice anywhere in the product, so a 'granted' row for one would be
    evidence of a consent that never happened. Guest work is processed as
    necessary to the service they asked for, and the ledger picks them up at
    /v1/auth/claim -- the moment the data first becomes identifiable.

    Both subject columns are nullable and ON DELETE SET NULL, so erasing an
    account leaves the consent record standing with no subject. That is the
    point: we must be able to show consent for data we no longer hold.
    """

    __tablename__ = "consent_events"
    __table_args__ = (
        CheckConstraint(
            "purpose IN ('service', 'talent_introduction')",
            name="consent_purpose_values",
        ),
        CheckConstraint(
            "action IN ('granted', 'withdrawn')",
            name="consent_action_values",
        ),
        # Not an XOR: both NULL is the erased-subject case above. Only both
        # set at once is nonsense.
        CheckConstraint(
            "NOT (user_id IS NOT NULL AND guest_session_id IS NOT NULL)",
            name="consent_subject_not_both",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    guest_session_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("guest_sessions.id", ondelete="SET NULL"), nullable=True
    )
    purpose: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(16), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    # The language they actually read the notice in, not their current preference.
    locale: Mapped[str] = mapped_column(String(16), nullable=False)
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    # Human-readable context only, e.g. 'claimed=3'. Never parsed by code.
    detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )


TALENT_PROFILE_SCHEMA_VERSION = 1


class TalentProfile(Base):
    """The structured profile we may hand to an employer, for one person.

    Keyed on the user, not on a resume: consent_events' subject is a user, so
    a withdrawal is one row against one profile rather than a fan-out over
    however many documents they happen to own. The resume only says where the
    content came from.

    Derived state, not a ledger. Unlike ConsentEvent and DisclosureEvent this
    row is updated in place and deleted outright -- on withdrawal, when the
    source resume goes, or when the person points somewhere else. The audit
    trail lives in those two append-only tables; this is a cache of a document
    we were told we may show.

    It holds no contact details by construction. There is no column for one,
    the payload schema has no field for one, and services.resume_facts.scrub_contacts
    strips them from the text fields anyway. A reader who has this still cannot
    reach the person except through Offerfy.
    """

    __tablename__ = "talent_profiles"
    __table_args__ = (
        # Named here rather than unique=True on the column, so that this and
        # alembic produce the same object. unique=True plus index=True renders
        # as one UNIQUE INDEX, while the migration writes a named UNIQUE
        # constraint and a plain index -- and ensure_schema() builds from these
        # models in production, so the two shapes have to agree or a later
        # drop_constraint finds nothing.
        UniqueConstraint("user_id", name="talent_profiles_user_id_key"),
        CheckConstraint(
            "years_experience IS NULL OR (years_experience >= 0 AND years_experience <= 60)",
            name="talent_profile_years_range",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    # CASCADE, not SET NULL as the ledgers use: this is a copy of personal
    # data, not evidence that it was collected, so erasing the account must
    # erase it.
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Which resume, and which revision of it, this was built from. CASCADE
    # because a profile with no source resume is unsourced -- deleting the
    # resume is one more automatic kill switch.
    source_resume_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False
    )
    source_revision_id: Mapped[str] = mapped_column(String(36), nullable=False)
    # Hash of everything that fed the build: the revision, its source, and the
    # accepted memory items. Staleness is computed by comparing this and the
    # revision pointer, so the publish path needs no code to invalidate
    # anything.
    input_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    schema_version: Mapped[int] = mapped_column(
        nullable=False, default=TALENT_PROFILE_SCHEMA_VERSION, server_default="1"
    )
    # Text, not JSON: disclosure_events.profile_content_hash is the evidence
    # that a recipient holds this exact payload, so the bytes have to be stable
    # across a write-read round trip. Postgres JSONB normalises key order and
    # numeric form and would break that. Nothing queries inside the blob --
    # the columns below exist for that. Same idiom as ResumeRevision.
    profile_json: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    # Denormalised for the list endpoint, never a second source of truth:
    # services.resume_facts.derived_columns rebuilds every one of these from profile_json on write.
    display_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    headline: Mapped[str | None] = mapped_column(String(255), nullable=True)
    years_experience: Mapped[int | None] = mapped_column(nullable=True)
    # Lowercased free text for the q filter, same plain-LIKE approach the jobs
    # router already uses.
    search_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    # Pipe-delimited and lowercased, '|python|go|', so LIKE '%|java|%' cannot
    # match 'javascript'.
    skills_text: Mapped[str] = mapped_column(Text, nullable=False, default="")

    built_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )
    model: Mapped[str] = mapped_column(String(128), nullable=False, default="")

    user: Mapped[User] = relationship(foreign_keys=[user_id])


RESUME_FACTS_SCHEMA_VERSION = 1


class ResumeFacts(Base):
    """The structured facts we extracted from one person's resume, for matching.

    The match-side twin of TalentProfile: the same extraction, the same column
    types, the same canonical-JSON idiom. It is a separate table rather than a
    flag on talent_profiles for two reasons. The consent lifetimes differ: a
    talent profile exists only while the person has opted in to employers
    seeing it and is deleted on withdrawal, whereas these facts exist so that
    Offerfy can match jobs for the person's own benefit and never leave their
    account. The deletion rules differ for the same reason. And talent_profiles'
    bytes are cited by the append-only disclosure ledger (profile_content_hash),
    so a second writer or a widened row would make that evidence describe
    something other than what was disclosed. Keeping the tables apart means
    nothing written here can move those bytes.

    Derived state, updated in place and rebuildable from the source resume at
    any time, like TalentProfile.
    """

    __tablename__ = "resume_facts"
    __table_args__ = (
        # Named, not unique=True on the column, so this and alembic produce the
        # same object -- same reasoning as talent_profiles_user_id_key above.
        UniqueConstraint("user_id", name="resume_facts_user_id_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    # CASCADE for the same reason as talent_profiles.user_id: this is a copy of
    # personal data, so erasing the account erases it.
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # CASCADE: facts with no source resume are unsourced.
    source_resume_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False
    )
    source_revision_id: Mapped[str] = mapped_column(String(36), nullable=False)
    # Hash of everything that fed the build, as in TalentProfile.input_hash.
    input_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    schema_version: Mapped[int] = mapped_column(
        nullable=False, default=RESUME_FACTS_SCHEMA_VERSION, server_default="1"
    )
    # Text, not JSON, for the same reason as TalentProfile.profile_json: the
    # bytes must be stable across a write-read round trip, and nothing queries
    # inside the blob -- the columns below exist for that.
    facts_json: Mapped[str] = mapped_column(Text, nullable=False)

    # Denormalised for matching, rebuilt from facts_json on write, never a
    # second source of truth. Same shapes as TalentProfile's columns.
    skills_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    search_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    years_experience: Mapped[int | None] = mapped_column(nullable=True)

    built_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )
    model: Mapped[str] = mapped_column(String(128), nullable=False, default="")

    user: Mapped[User] = relationship(foreign_keys=[user_id])


class JobPreference(Base):
    """What a person wants next: the intent a resume cannot supply.

    ResumeFacts says where someone is and what they have done; it never says
    what they want. This table is that other half of a match profile.

    The EXISTENCE OF A ROW is the marker that the person has stated their own
    preferences, which is why no extra column records it. Until that first
    save there is no row at all: the API serves a transient seed recomputed
    from the current facts on every read, so rebuilding the facts of someone
    who has never saved changes what they see. Once the row exists it is
    written only by the user, and a rebuild of resume_facts must never
    overwrite it. That rule is the whole reason this is a separate table
    rather than more columns on ResumeFacts: facts are derived and rebuilt on
    every resume change, preferences are stated and must survive every
    rebuild untouched.

    target_functions and target_locations are pipe-delimited and lowercased,
    '|backend|infra|', for the same reason as TalentProfile.skills_text:
    LIKE '%|ml|%' cannot match 'html'. remote_required is a genuine
    tri-state matching Job.remote: True is remote-only, False is on-site
    only, None is no preference. activity has no CHECK constraint (see
    028_job_facets): the vocabulary may grow and one writer owns it.
    """

    __tablename__ = "job_preferences"
    __table_args__ = (
        UniqueConstraint("user_id", name="job_preferences_user_id_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    # CASCADE: personal data, erased with the account.
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    target_functions: Mapped[str] = mapped_column(Text, nullable=False, default="")
    target_locations: Mapped[str] = mapped_column(Text, nullable=False, default="")
    target_seniority: Mapped[str | None] = mapped_column(String(16), nullable=True)
    remote_required: Mapped[bool | None] = mapped_column(nullable=True)
    # actively_looking | browsing | paused
    activity: Mapped[str] = mapped_column(
        String(16), nullable=False, default="actively_looking"
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )


class Application(Base):
    """One person's relationship to one posting: saved, tailored, applied...

    One row per (user, job), enforced by the unique constraint. It is the
    spine of the dashboard: the record that someone went after a posting,
    independent of whichever resume they used to do it.

    tailor_resume_id is ON DELETE SET NULL, not CASCADE, on purpose. The
    tailored resume is a means; the application is the fact. Deleting the
    tailor must not erase the record that you applied. user_id and job_id
    CASCADE: the row is personal data erased with the account, and is
    meaningless once its posting is gone.

    status and source have no CHECK constraint, matching
    JobPreference.activity: their vocabularies (STATUSES, SOURCES in
    app.services.jobs.applications) may grow and one writer owns them.
    last_status_at is stamped on creation and thereafter only by the service,
    at each status change. It has no onupdate: a notes edit or a tailor-id
    re-link must not reset the dashboard's "days quiet" clock.
    """

    __tablename__ = "applications"
    __table_args__ = (
        UniqueConstraint("user_id", "job_id", name="applications_user_id_job_id_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False
    )
    tailor_resume_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    applied_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    applied_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # When the employer answered, whatever the answer was. Set once and never
    # cleared while the row stays past `applied`.
    #
    # This exists because `status` alone cannot answer "did they reply?" once a
    # row is closed: closing overwrites the status, so a rejection and a
    # silence both end up as `closed` and are indistinguishable afterwards.
    # Reply rate and the pipeline diagram are both computed off this column
    # rather than off the status, which is why it is a column and not a
    # derivation -- there is nothing left to derive it from.
    #
    # Written only by services.jobs.applications.set_status: implied by a move
    # to `interviewing` (you cannot be interviewing without having heard back)
    # and stated explicitly when closing, because "not moving forward" means
    # both "they said no" (a reply) and "nobody ever answered" (not one).
    replied_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_status_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    # Read-only convenience for the dashboard (pipeline eager-loads it). No
    # schema effect; the foreign key above is the whole relationship in SQL.
    job: Mapped["Job"] = relationship(viewonly=True, lazy="select")


class Digest(Base):
    """One person's weekly digest: the shortlist they were shown for a week.

    One row per (user, period_start), enforced by the unique constraint, so a
    rebuild for the same week finds the existing row rather than adding a
    second. A digest is frozen once written, apart from opened_at: nothing here
    has an onupdate, and the page reads back exactly what was built. built_at,
    model and input_hash record how it was made; candidate_count is how many
    postings were scored to produce it. opened_at is stamped the first time the person
    views it.

    status ("full", "degraded", "empty") has no CHECK constraint, matching
    JobPreference.activity and Application.status: the vocabulary lives with
    its one writer in app.services.jobs.digest.
    """

    __tablename__ = "digests"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "period_start", name="digests_user_id_period_start_key"
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    period_start: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    built_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    model: Mapped[str] = mapped_column(String(64), nullable=False)
    input_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    candidate_count: Mapped[int] = mapped_column(Integer, nullable=False)
    opened_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Read-only convenience, ordered here so no call site restates it. No
    # schema effect (no migration); digest_items.digest_id above is the whole
    # relationship in SQL.
    items: Mapped[list["DigestItem"]] = relationship(
        viewonly=True,
        lazy="select",
        order_by="(DigestItem.track, DigestItem.rank)",
    )


class DigestItem(Base):
    """One posting in one digest, with the score and prose it was shown with.

    track is in the unique constraint for history, not for a live invariant:
    a posting used to appear under both tracks of one digest, and
    (digest_id, job_id) alone would have forbidden that. The tracks are now
    disjoint by construction (app.services.jobs.digest.classify), so no build
    writes a job_id twice -- but the digests built before that change still
    hold such pairs, so the narrower constraint cannot be created without
    first rewriting frozen rows. rank orders the item within its track.

    The four component probabilities (requirements_met, seniority_fit,
    location_fit, direction_fit) are stored rather than derived: they are the
    model's judgement at build time, and recomputing them later would give a
    different answer from the one the person was shown. A degraded digest
    holds items with no tier, score or prose, so all of those are nullable.

    Like Digest, frozen once written: no onupdate anywhere. track and tier
    have no CHECK constraint (see app.services.jobs.digest).
    """

    __tablename__ = "digest_items"
    __table_args__ = (
        UniqueConstraint(
            "digest_id", "job_id", "track", name="digest_items_digest_id_job_id_track_key"
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    digest_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("digests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False
    )
    rank: Mapped[int] = mapped_column(Integer, nullable=False)
    track: Mapped[str] = mapped_column(String(16), nullable=False)
    tier: Mapped[str | None] = mapped_column(String(16), nullable=True)
    fit_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    gap: Mapped[str | None] = mapped_column(Text, nullable=True)
    requirements_met: Mapped[float | None] = mapped_column(Float, nullable=True)
    seniority_fit: Mapped[float | None] = mapped_column(Float, nullable=True)
    location_fit: Mapped[float | None] = mapped_column(Float, nullable=True)
    direction_fit: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Read-only convenience. No schema effect; the job_id foreign key above is
    # the whole relationship in SQL.
    job: Mapped["Job"] = relationship(viewonly=True, lazy="select")


class JobScore(Base):
    """One cached judgement of one posting for one person.

    One row per (user, job), enforced by the unique constraint. The two hashes
    are recorded rather than keyed on: keying on them would accumulate a row
    per resume edit per posting without bound, whereas one row per pair with
    the hashes written down still answers "is this score stale?" and stays
    bounded at the pairs a person could ever be shown. facts_input_hash is the
    input_hash of the stored ResumeFacts row actually scored against (never a
    recomputation from the live resume), and description_hash is the
    JobFacets hash of the posting text; a change in either makes it a new
    question. See section 1 of
    docs/superpowers/specs/2026-11-19-onboarding-first-run-design.md.

    tier and fit_score are nullable because not every answer the provider
    gives is a score. A refusal is an answer, not a zero: it is stored with
    outcome="refused" and no tier, so the pair is not re-bought on every pass,
    and reading a number off it would invent a confident "no". The four
    component probabilities are likewise nullable, as are reason, gap and
    prose_model, which are written only when prose was bought.

    outcome ("scored", "refused", "prose_rejected" -- see OUTCOMES) has no
    CHECK constraint, matching Digest.status: the vocabulary lives here, with
    its one writer in the scoring service. "prose_rejected" is a score that
    stands whose sentence the citation validator dropped, recorded so the
    prose is not re-bought every pass.
    """

    __tablename__ = "job_scores"
    __table_args__ = (
        UniqueConstraint("user_id", "job_id", name="job_scores_user_id_job_id_key"),
    )

    OUTCOMES = ("scored", "refused", "prose_rejected")

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("jobs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    facts_input_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    description_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    model: Mapped[str] = mapped_column(String(64), nullable=False)
    tier: Mapped[str | None] = mapped_column(String(16), nullable=True)
    fit_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    requirements_met: Mapped[float | None] = mapped_column(Float, nullable=True)
    seniority_fit: Mapped[float | None] = mapped_column(Float, nullable=True)
    location_fit: Mapped[float | None] = mapped_column(Float, nullable=True)
    direction_fit: Mapped[float | None] = mapped_column(Float, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    gap: Mapped[str | None] = mapped_column(Text, nullable=True)
    prose_model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    outcome: Mapped[str] = mapped_column(String(16), nullable=False)
    scored_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # When this pair was first judged. Written once, on insert, and never
    # again -- a rescore moves scored_at and leaves this alone.
    #
    # The two dates answer two questions and must not be conflated. scored_at
    # is "when was this judgement made", which the dashboard shows and
    # score_sweep.sweep_order sorts by to find the longest-unswept person.
    # created_at is "when did this posting become new to this person", which
    # is what match_sweep.arrival_rows windows on. Keyed on scored_at, a
    # resume edit announced the reader's whole match set as new again: the
    # sweep rebuilds the facts, every facts_input_hash goes stale, up to 30
    # pairs are rescored, and all of them get a fresh scored_at -- "15 new
    # roles for you since you last looked" above fifteen roles they had
    # already seen. That is the design's first anti-goal, and section 5's "a
    # posting is new to the reader exactly once".
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class TailorRun(Base):
    """One server-driven first pass over a tailor resume against its posting.

    The same shape as ResumeImport and for the same reason: offerfy-api runs
    uvicorn with two workers and a reconnecting client can land on either, so
    the only place progress can live is Postgres. `heartbeat_at` tells a
    runner that died mid-pass from one still working, and `version` is the
    reconnection contract -- a client re-renders when it moves.

    It exists because the pass used to be a chat message the *frontend* sent.
    That had two faults this table fixes. The canned prompt was persisted with
    role="user", so it read as if the person had typed it; and the work lived
    in one SSE response, so a reload mid-pass lost it with no way to tell --
    the frontend's "has this resume been kickstarted" flag was `messages
    length > 0`, which the orphaned user row itself satisfied, so it never
    re-fired. See app.services.tailor_runner, which writes no user message at
    all.

    No steps table, unlike resume_imports: an import's agent declares its own
    section plan and edits them one at a time, while this pass has four fixed
    stages (read the resume, read the posting, map its requirements, propose
    changes). `phase` is the one thing the card needs instead, and it is ours,
    not the model's.

    Those four stage names live in `phase`, which is why this is still not a
    steps table: the list is a constant in `app.services.tailor_run.PHASES`
    and in the card, so the only per-run state is how far along it got. A
    terminal row keeps its phase for that reason -- it is the furthest stage
    reached, and the card draws everything past it as skipped rather than
    claiming four ticks on a pass that skipped a tool.

    `job_id` is nullable and carried here rather than only reached through
    `applications`: a tailor made from the editor's own dialog has no posting,
    a guest has no applications row at all (applications.user_id is NOT NULL),
    and a run should say what it was about without a join.
    """

    __tablename__ = "tailor_runs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('running', 'done', 'failed')",
            name="tailor_runs_status_values",
        ),
        CheckConstraint(
            # The four current stages, plus the three this table shipped with.
            # The legacy values are kept rather than tidied away because a
            # pass can outlive a deploy: only `finish`/`fail` clear `phase`,
            # and a stale run keeps its last one forever, so a narrowing
            # constraint could fail on live data.
            "phase IS NULL OR phase IN ("
            "'read_resume', 'read_job', 'mapping', 'proposing', "
            "'reading', 'assessing', 'writing')",
            name="tailor_runs_phase_values",
        ),
        # The same DB-level guard resume_imports carries, for the same race:
        # start_run's check-then-insert is not atomic across two workers.
        Index(
            "tailor_runs_one_running_per_resume",
            "resume_id",
            unique=True,
            postgresql_where=text("status = 'running'"),
            sqlite_where=text("status = 'running'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    resume_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # CASCADE matches applications.job_id: a posting that is deleted outright
    # takes its runs with it rather than leaving them pointing at nothing.
    job_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("jobs.id", ondelete="CASCADE"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    phase: Mapped[str | None] = mapped_column(String(16), nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    heartbeat_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class ResumeContent(Base):
    """A structured snapshot of one resume's content, for switching templates.

    Derived state, like TalentProfile above and for the same reason: a
    separate table rather than a widening of Resume keeps "derived,
    disposable, rebuildable" legible, and content_json is Text rather than
    JSONB because nothing queries inside the blob and Postgres JSONB would
    normalise key order and numeric form -- see profile_json above.

    Resume.typst_source stays authoritative. derived_from_hash is
    revisions.source_hash() of the source this snapshot was extracted from
    (the same function that produces ResumeRevision.content_hash -- not a
    second hash), and the row is fresh exactly when that still equals
    source_hash(resume.typst_source). A stale row is not deleted; it is
    simply ignored by stored_content and overwritten by the next
    store_content.
    """

    __tablename__ = "resume_contents"
    __table_args__ = (
        # Named, not unique=True on the column, so this and alembic produce
        # the same two objects -- same reasoning as
        # talent_profiles_user_id_key above.
        UniqueConstraint("resume_id", name="resume_contents_resume_id_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    # CASCADE: a snapshot with no source resume is unsourced, same as
    # TalentProfile.source_resume_id.
    resume_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("resumes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Text, not JSON: same idiom as TalentProfile.profile_json and
    # ResumeRevision.typst_source -- nothing queries inside the blob.
    content_json: Mapped[str] = mapped_column(Text, nullable=False)
    derived_from_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    model: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    built_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )


class TalentApiKey(Base):
    """A credential we issue to one named organisation, by hand.

    Not self-serve, and no route anywhere mints one except the admin endpoint.
    That rule is unchanged for this credential. The self-serve agent key a
    user generates in settings for the MCP server is a different table, a
    different prefix (``ofa_``, not ``ofk_``) and a different door; do not
    merge the two. There is still no machine OAuth server, and
    apps/frontend/lib/agent-markdown.ts says so.

    key_hash follows GuestSession.key_hash: unsalted SHA-256 of the raw token.
    Correct here for the same reason it is there -- the secret is 256 bits from
    secrets.token_urlsafe, not a guessable password, so stretching buys nothing
    and lookup stays one indexed equality. Do not "fix" this to bcrypt; it
    would break the lookup without making the token harder to guess.

    revoked_at and last_used_at are mutable, unlike the ledgers below. This is
    credential state, not a record of what happened.
    """

    __tablename__ = "talent_api_keys"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    # Who holds it, in words, so a disclosure row can name them to the person
    # whose profile they read.
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    contact: Mapped[str] = mapped_column(String(320), nullable=False)
    created_by: Mapped[str] = mapped_column(String(320), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class AgentApiKey(Base):
    """A credential a signed-in user mints for their own AI assistant.

    Self-serve and per-user: the holder acts as the user who minted it, on that
    user's own account, through the MCP surface. This is a different door from
    TalentApiKey above, which an operator issues by hand to an outside
    organisation to read profiles. The two share no table, no token prefix
    (ofa_ here, ofk_ there) and no hash function.

    key_hash is unsalted SHA-256 of the raw token, for the same reason as
    TalentApiKey.key_hash: the secret is 256 bits from secrets.token_urlsafe,
    so stretching buys nothing and lookup stays one indexed equality. Do not
    "fix" this to bcrypt.

    user_id cascades: a token is personal data and goes with the account.
    revoked_at and last_used_at are mutable credential state, not a ledger.
    """

    __tablename__ = "agent_api_keys"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    key_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class AgentToolCall(Base):
    """One MCP tool call made with an AgentApiKey: the audit trail and the quota.

    Written on its own session (see app.services.mcp_audit), never the request's,
    so refusals and errors are recorded too. Deliberately holds no arguments:
    they carry resume content. Only the tool name, which resume it was about
    (resume_id is a plain string, not a foreign key, so the record outlives the
    resume) and the outcome ("ok", "refused", "error" or "throttled"; no CHECK
    constraint, matching JobScore.outcome). "throttled" is the quota's own
    refusal and is the one outcome the quota does not count.

    Both foreign keys cascade: the rows go with the key and with the account.
    created_at takes a Python-side default so a test or backfill can set it; a
    server default would make every row look current to the hourly quota.
    """

    __tablename__ = "agent_tool_calls"
    # The quota query (WHERE key_id = ? AND created_at >= ?) runs on every tool
    # call; this composite serves it. user_id (settings page) and created_at
    # keep their single-column indexes.
    __table_args__ = (Index("ix_agent_tool_calls_key_created", "key_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    key_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("agent_api_keys.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    tool: Mapped[str] = mapped_column(String(64), nullable=False)
    resume_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    outcome: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )


DISCLOSURE_PURPOSES = ("talent_introduction",)
DISCLOSURE_SCOPES = ("summary", "full")


class DisclosureEvent(Base):
    """One person's profile, handed to one recipient, once.

    Append-only, like ConsentEvent and for the same reason: this is the
    evidence behind "we will require anyone who already has it to stop using
    it". You cannot keep that promise without being able to list who they are.

    A row is one disclosure of one data subject to one recipient -- not one
    HTTP request. A list page returning twenty profiles writes up to twenty
    rows, because the obligation is per (recipient, subject) and a per-request
    row cannot answer the only question that matters at withdrawal time.

    recipient_label and recipient_contact are copied in at write time rather
    than read through api_key_id, so the row still names a human to contact
    after the key is revoked or deleted. Both subject columns are nullable and
    ON DELETE SET NULL: an erased account, or a deleted key, leaves the record
    standing. profile_content_hash pins which payload they hold, which is why
    talent_profiles.profile_json is stored as stable bytes.

    There is deliberately no mutable state column for whether the obligation
    has been discharged. That is derived -- see
    app.services.disclosure.pending_obligations -- and discharge is itself
    recorded by appending a StopUseNotice.
    """

    __tablename__ = "disclosure_events"
    __table_args__ = (
        CheckConstraint(
            "purpose IN ('talent_introduction')", name="disclosure_purpose_values"
        ),
        CheckConstraint(
            "scope IN ('summary', 'full')", name="disclosure_scope_values"
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    api_key_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("talent_api_keys.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    recipient_label: Mapped[str] = mapped_column(String(255), nullable=False)
    recipient_contact: Mapped[str] = mapped_column(String(320), nullable=False)
    purpose: Mapped[str] = mapped_column(String(32), nullable=False)
    scope: Mapped[str] = mapped_column(String(16), nullable=False)
    profile_content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    # Which endpoint handed it over, for reading the ledger back later.
    route: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )


STOP_USE_CHANNELS = ("manual_email",)


class StopUseNotice(Base):
    """We told one recipient to stop using one person's profile.

    Append-only, and the other half of the withdrawal promise. channel is
    'manual_email' because that is the truth: there is no mailer in this
    codebase, so an operator sends it and records that they did -- the same way
    the privacy policy already handles access and deletion requests.

    Deliberately not a flag on DisclosureEvent. A discharge is a thing that
    happened at a time, by someone, and re-granting then withdrawing again
    reopens the obligation rather than reusing the old answer.
    """

    __tablename__ = "stop_use_notices"
    __table_args__ = (
        CheckConstraint(
            "channel IN ('manual_email')", name="stop_use_channel_values"
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    api_key_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("talent_api_keys.id", ondelete="SET NULL"), nullable=True
    )
    recipient_contact: Mapped[str] = mapped_column(String(320), nullable=False)
    # Which withdrawal this discharges, when we can still see it.
    withdrawn_consent_event_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("consent_events.id", ondelete="SET NULL"), nullable=True
    )
    channel: Mapped[str] = mapped_column(String(32), nullable=False)
    sent_by: Mapped[str] = mapped_column(String(320), nullable=False)
    detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )


class ResumeImport(Base):
    """One attempt at importing an uploaded resume, section by section.

    Progress lives here rather than in process memory because offerfy-api
    runs uvicorn with two workers and a reconnecting client can land on
    either one -- only Postgres is shared between them. `heartbeat_at` lets a
    runner that died mid-import be told apart from one still working, and
    `version` lets a reconnecting client ask "what changed since I last
    looked" without replaying the whole step list. `applied` is read by the
    later snapshot payload as the count of edits the agent has made so far.
    """

    __tablename__ = "resume_imports"
    __table_args__ = (
        CheckConstraint(
            "status IN ('running', 'done', 'failed')",
            name="resume_imports_status_values",
        ),
        # A DB-level guard against two `running` rows for the same resume,
        # not just the application-level check in services.import_run.start_run.
        # offerfy-api runs uvicorn with two workers sharing only Postgres, so a
        # check-then-insert race (e.g. Retry double-clicked) must be caught by
        # the database, not just by a query that ran first. Partial unique
        # indexes are supported by both Postgres and SQLite 3.8+, so this is
        # enforced in tests too.
        Index(
            "resume_imports_one_running_per_resume",
            "resume_id",
            unique=True,
            postgresql_where=text("status = 'running'"),
            sqlite_where=text("status = 'running'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    resume_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    file_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    applied: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    heartbeat_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    resume: Mapped[Resume] = relationship(back_populates="imports")


class ResumeImportStep(Base):
    """One section the import agent declared it would edit, in order.

    `key` is the agent's own stable name for the section (e.g. "education"),
    unique per import so the agent can report progress on a key without the
    runner having to guess which row that refers to. `seq` is the declared
    order, independent of any ordering `id` would imply.
    """

    __tablename__ = "resume_import_steps"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'active', 'done', 'skipped')",
            name="resume_import_step_status_values",
        ),
        UniqueConstraint("import_id", "key", name="resume_import_steps_import_id_key_key"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    import_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("resume_imports.id", ondelete="CASCADE"), nullable=False
    )
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    key: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
