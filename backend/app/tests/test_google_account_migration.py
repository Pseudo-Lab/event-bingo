import importlib.util
from pathlib import Path
import secrets

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text

pytestmark = [pytest.mark.db_integration, pytest.mark.anyio]


async def test_account_upgrade_downgrade_preserves_legacy_records(integration_db_session):
    migration_path = Path(__file__).parents[1] / "migrations/versions/c5d6e7f8a9b0_add_unified_service_accounts.py"
    spec = importlib.util.spec_from_file_location("google_account_migration", migration_path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = integration_db_session.bind
    schema = "google_account_migration_" + secrets.token_hex(6)
    async with engine.begin() as connection:
        await connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        await connection.execute(text(f'SET LOCAL search_path TO "{schema}"'))
        await connection.execute(text("CREATE TABLE admins (id INTEGER PRIMARY KEY, email TEXT NOT NULL)"))
        await connection.execute(text("CREATE TABLE bingo_user (user_id INTEGER PRIMARY KEY, user_email TEXT NOT NULL)"))
        await connection.execute(text("CREATE TABLE event_reference (admin_id INTEGER REFERENCES admins(id), user_id INTEGER REFERENCES bingo_user(user_id))"))
        await connection.execute(text("INSERT INTO admins VALUES (7,'owner@example.test')"))
        await connection.execute(text("INSERT INTO bingo_user VALUES (19,'participant@example.test')"))
        await connection.execute(text("INSERT INTO event_reference VALUES (7,19)"))

        def apply(conn, operation):
            with Operations.context(MigrationContext.configure(conn)):
                operation()

        await connection.run_sync(lambda conn: apply(conn, migration.upgrade))
        assert (await connection.execute(text("SELECT account_id FROM admins WHERE id=7"))).scalar_one() is None
        await connection.execute(text("INSERT INTO service_accounts (id,supabase_user_id) VALUES (1,'verified-google-subject')"))
        await connection.execute(text("UPDATE admins SET account_id=1 WHERE id=7"))
        await connection.execute(text("UPDATE bingo_user SET account_id=1 WHERE user_id=19"))
        assert (await connection.execute(text("SELECT * FROM event_reference"))).one() == (7, 19)
        await connection.run_sync(lambda conn: apply(conn, migration.downgrade))
        assert (await connection.execute(text("SELECT user_email FROM bingo_user WHERE user_id=19"))).scalar_one() == "participant@example.test"
        assert (await connection.execute(text("SELECT * FROM event_reference"))).one() == (7, 19)
        await connection.run_sync(lambda conn: apply(conn, migration.upgrade))
        await connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
