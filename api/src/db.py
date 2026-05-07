"""Database engine, session factory, and a tiny SQL migration runner.

Migrations are plain ``.sql`` files in ``api/migrations/`` named
``NNN_description.sql``. We track applied versions in a
``schema_migrations`` table and apply each new file in a transaction.
"""
from __future__ import annotations

from collections.abc import Generator
from pathlib import Path
from typing import Final

from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlmodel import Session, create_engine

from .config import Settings, get_settings
from .logging_config import get_logger

logger = get_logger(__name__)

_engine: Engine | None = None

MIGRATIONS_DIR: Final[Path] = Path(__file__).resolve().parent.parent / "migrations"

_BOOTSTRAP_SQL = """
CREATE TABLE IF NOT EXISTS schema_migrations (
    version    VARCHAR PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT NOW()
);
""".strip()


def init_engine(settings: Settings | None = None) -> Engine:
    """Create the global SQLAlchemy engine. Idempotent."""
    global _engine
    if _engine is not None:
        return _engine
    cfg = settings or get_settings()
    _engine = create_engine(
        cfg.database_url,
        pool_size=5,
        max_overflow=10,
        pool_pre_ping=True,
        pool_recycle=300,
        echo=False,
        future=True,
    )
    return _engine


def get_engine() -> Engine:
    """Return the active engine, creating it on first call."""
    if _engine is None:
        return init_engine()
    return _engine


def reset_engine_for_tests(engine: Engine | None) -> None:
    """Test helper — replace the global engine.

    Tests use SQLite (in-memory). Production code never calls this.
    """
    global _engine
    _engine = engine


def get_session() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session per request."""
    engine = get_engine()
    with Session(engine) as session:
        yield session


# --------------------------------------------------------------------------- #
#  Migration runner                                                           #
# --------------------------------------------------------------------------- #

def _list_migrations() -> list[Path]:
    """Return all migration files sorted by filename (i.e. version order)."""
    if not MIGRATIONS_DIR.is_dir():
        return []
    return sorted(MIGRATIONS_DIR.glob("[0-9]*.sql"))


def _applied_versions(engine: Engine) -> set[str]:
    """Read the set of versions already applied from schema_migrations."""
    with engine.begin() as conn:
        conn.execute(text(_BOOTSTRAP_SQL))
        rows = conn.execute(text("SELECT version FROM schema_migrations")).fetchall()
    return {row[0] for row in rows}


def run_migrations(engine: Engine | None = None) -> list[str]:
    """Apply any unapplied migrations.

    Returns the list of versions newly applied (in order). Each migration
    runs in its own transaction, so a failure halts the runner without
    partially applying.
    """
    eng = engine or get_engine()
    files = _list_migrations()
    if not files:
        logger.info("migrations_dir_empty", path=str(MIGRATIONS_DIR))
        return []

    applied = _applied_versions(eng)
    newly_applied: list[str] = []

    for path in files:
        version = path.stem  # e.g. "001_initial"
        if version in applied:
            continue
        sql = path.read_text(encoding="utf-8")
        logger.info("migration_applying", version=version, path=str(path))
        with eng.begin() as conn:
            # Some drivers don't support multi-statement strings via execute();
            # split on `;\n` is fragile. Instead we use the connection's
            # exec_driver_sql which handles multi-statement scripts on psycopg2.
            conn.exec_driver_sql(sql)
            conn.execute(
                text("INSERT INTO schema_migrations (version) VALUES (:v)"),
                {"v": version},
            )
        newly_applied.append(version)
        logger.info("migration_applied", version=version)

    if not newly_applied:
        logger.info("migrations_up_to_date", applied_count=len(applied))
    return newly_applied
