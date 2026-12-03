"""allow curated as a job source

A hand-written posting for an employer that publishes a real opening with
nothing machine-readable behind it needs an eighth live value in the
jobs.job_source_values check constraint. See services/jobs/curated.py for what
does and does not belong in that file, and AGENTS.md section 8b.

Revision ID: 044_curated_source
Revises: 043_agent_api_keys
"""

from alembic import op

revision = "044_curated_source"
down_revision = "043_agent_api_keys"
branch_labels = None
depends_on = None

_OLD = (
    "source IN ('greenhouse', 'lever', 'ashby', 'smartrecruiters', "
    "'workday', 'synology', 'line', 'taiwanjobs')"
)
_NEW = (
    "source IN ('greenhouse', 'lever', 'ashby', 'smartrecruiters', "
    "'workday', 'synology', 'line', 'curated', 'taiwanjobs')"
)


def upgrade() -> None:
    # sqlite cannot ALTER a constraint, and the test suite builds its schema from
    # the models rather than from alembic, so skipping there costs nothing.
    if op.get_bind().dialect.name == "sqlite":
        return
    op.drop_constraint("job_source_values", "jobs", type_="check")
    op.create_check_constraint("job_source_values", "jobs", _NEW)


def downgrade() -> None:
    if op.get_bind().dialect.name == "sqlite":
        return
    # Fails while any curated row exists, which is correct: the narrower
    # constraint cannot describe that data. Delete those rows first if you
    # genuinely mean to go back.
    op.drop_constraint("job_source_values", "jobs", type_="check")
    op.create_check_constraint("job_source_values", "jobs", _OLD)
