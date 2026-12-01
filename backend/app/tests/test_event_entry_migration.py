"""Opt-in regression check using the isolated development Postgres only."""
import importlib.util
import os
from pathlib import Path
import secrets
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine


@unittest.skipUnless(os.getenv("RUN_ISOLATED_MIGRATION_TESTS") == "1", "isolated Postgres required")
class EventEntryMigrationTest(unittest.IsolatedAsyncioTestCase):
    async def test_fresh_baseline_and_legacy_columns_preserve_rows(self):
        url = make_url(os.environ["DB_URL"])
        self.assertEqual((url.host, url.database), ("database", "bingo_development"))
        path = Path(__file__).parents[1] / "migrations/versions/d2f4a8c9b1e3_add_event_entry_settings.py"
        spec = importlib.util.spec_from_file_location("entry_settings_migration", path)
        migration = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(migration)
        engine = create_async_engine(url)
        try:
            for existing in (False, True):
                with self.subTest(existing=existing):
                    async with engine.begin() as connection:
                        schema = "entry_migration_test_" + secrets.token_hex(6)
                        await connection.execute(text(f'CREATE SCHEMA "{schema}"'))
                        await connection.execute(text(f'SET LOCAL search_path TO "{schema}"'))
                        columns = ", expected_attendee_count INTEGER, restrict_before_start BOOLEAN NOT NULL" if existing else ""
                        await connection.execute(text(f"CREATE TABLE events (id INTEGER PRIMARY KEY{columns})"))
                        await connection.execute(text("INSERT INTO events VALUES (1, 37, false)" if existing else "INSERT INTO events VALUES (1)"))

                        def upgrade(conn):
                            with Operations.context(MigrationContext.configure(conn)):
                                migration.upgrade()

                        await connection.run_sync(upgrade)
                        await connection.run_sync(upgrade)
                        row = (await connection.execute(text("SELECT id, expected_attendee_count, restrict_before_start FROM events"))).one()
                        self.assertEqual(tuple(row), (1, 37, False) if existing else (1, None, True))
                        await connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        finally:
            await engine.dispose()
