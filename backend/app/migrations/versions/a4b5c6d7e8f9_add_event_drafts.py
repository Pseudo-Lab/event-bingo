"""Add private organizer drafts, independent of public events."""
from alembic import op
import sqlalchemy as sa
revision = "a4b5c6d7e8f9"
down_revision = "f3a4b5c6d7e8"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("event_drafts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("admin_id", sa.Integer(), sa.ForeignKey("admins.id"), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("published_event_id", sa.Integer(), sa.ForeignKey("events.id", ondelete="CASCADE")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False))
    op.create_index("ix_event_drafts_admin_id", "event_drafts", ["admin_id"])


def downgrade():
    op.drop_table("event_drafts")
