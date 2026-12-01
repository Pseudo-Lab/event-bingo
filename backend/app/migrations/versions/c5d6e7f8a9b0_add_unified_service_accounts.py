"""Link organizer and participant profiles to one verified Google account.

Existing IDs and references stay intact; historical rows are linked on proof
of ownership, never by a bulk email/name merge.
"""
from alembic import op
import sqlalchemy as sa

revision = "c5d6e7f8a9b0"
down_revision = "a4b5c6d7e8f9"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("service_accounts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("supabase_user_id", sa.String(128), nullable=False),
        sa.UniqueConstraint("supabase_user_id", name="uq_service_accounts_supabase_user_id"))
    for table in ("admins", "bingo_user"):
        op.add_column(table, sa.Column("account_id", sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_{table}_account_id", table, "service_accounts", ["account_id"], ["id"])
        op.create_unique_constraint(f"uq_{table}_account_id", table, ["account_id"])


def downgrade():
    for table in ("bingo_user", "admins"):
        op.drop_constraint(f"uq_{table}_account_id", table, type_="unique")
        op.drop_constraint(f"fk_{table}_account_id", table, type_="foreignkey")
        op.drop_column(table, "account_id")
    op.drop_table("service_accounts")
