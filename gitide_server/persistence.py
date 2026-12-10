"""Local-first persistence primitives.

Keep storage policy separate from SQLAlchemy models. No cloud connection is
selected implicitly; project/customer database connections are not affected.
"""
from contextlib import closing
from pathlib import Path
import os
import sqlite3
import tempfile
import time

from sqlalchemy import create_engine, event
from sqlalchemy.engine import URL

BUSY_TIMEOUT_MS = 5000


def create_sqlite_engine(database_path):
    """Construct the local application engine, not a user's external DB."""
    path = Path(database_path).absolute()
    engine = create_engine(
        URL.create("sqlite", database=str(path)),
        connect_args={"timeout": BUSY_TIMEOUT_MS / 1000},
        echo=False,
    )

    @event.listens_for(engine, "connect")
    def configure(connection, _record):
        cursor = connection.cursor()
        try:
            cursor.execute(f"PRAGMA busy_timeout={BUSY_TIMEOUT_MS}")
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode")
            if cursor.fetchone()[0].lower() != "wal":
                cursor.execute("PRAGMA journal_mode=WAL")
                if cursor.fetchone()[0].lower() != "wal":
                    raise RuntimeError("SQLite WAL is unavailable for the application database.")
            cursor.execute("PRAGMA synchronous=FULL")
        finally:
            cursor.close()

    return engine


def _open_readonly(path):
    source = Path(path).resolve(strict=True)
    if not source.is_file():
        raise ValueError("Expected an existing SQLite database file.")
    return sqlite3.connect(source.as_uri() + "?mode=ro", uri=True, timeout=5)


def database_health(database_path):
    """Read-only health metadata. Never return document contents or credentials."""
    with closing(_open_readonly(database_path)) as db:
        integrity = db.execute("PRAGMA quick_check").fetchall()
        foreign_key_violations = sum(1 for _ in db.execute("PRAGMA foreign_key_check"))
        journal_mode = db.execute("PRAGMA journal_mode").fetchone()[0]
        # Probe the actual linked SQLite library rather than assuming FTS5 support.
        try:
            db.execute("CREATE VIRTUAL TABLE temp.okestre_fts_probe USING fts5(content)")
            fts5 = True
        except sqlite3.OperationalError:
            fts5 = False
        return {
            "sqlite_version": sqlite3.sqlite_version,
            "journal_mode": journal_mode,
            "integrity_ok": integrity == [("ok",)],
            "foreign_key_violations": foreign_key_violations,
            "fts5_available": fts5,
        }


def copy_database(source, destination):
    """SQLite-consistent online backup or offline recovery into a NEW file.

    The destination is published only after SQLite backup and integrity check.
    No replacement of an existing database, no copying of live WAL sidecars.
    Both source and destination must be explicitly chosen by the caller.
    """
    source = Path(source).resolve(strict=True)
    destination = Path(destination).absolute()
    if any(p.exists() or p.is_symlink() for p in [destination, *[Path(str(destination) + suffix) for suffix in ('-wal', '-shm', '-journal')]]):
        raise FileExistsError("Refusing to overwrite an existing database.")
    parent = destination.parent.resolve(strict=True)
    destination = parent / destination.name
    if destination == source:
        raise ValueError("Source and destination must differ.")
    descriptor, name = tempfile.mkstemp(prefix=".okestre-db-", suffix=".tmp", dir=parent)
    os.close(descriptor)
    temporary = Path(name)
    try:
        with closing(_open_readonly(source)) as src, closing(sqlite3.connect(temporary)) as dst:
            deadline = time.monotonic() + 30
            def progress(status, remaining, total):
                if time.monotonic() > deadline:
                    raise TimeoutError('SQLite backup deadline exceeded.')
            src.backup(dst, pages=128, progress=progress, sleep=0.05)
            # Publish a self-contained file, never a WAL-mode database requiring
            # the temporary filename's sidecars to recover its committed data.
            mode = dst.execute("PRAGMA journal_mode=DELETE").fetchone()[0]
            if mode.lower() != "delete":
                raise RuntimeError("Could not finalize backup journal mode.")
            if dst.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise RuntimeError("SQLite backup failed integrity verification.")
        with temporary.open("r+b") as stream:
            os.fsync(stream.fileno())
        # A hard-link creates the final name atomically and fails if it exists.
        # NTFS and standard local Linux filesystems support this. Fail closed on
        # unsupported filesystems instead of silently overwriting a backup.
        health = database_health(temporary)
        os.link(temporary, destination)
        return health
    finally:
        temporary.unlink(missing_ok=True)
        for suffix in ("-wal", "-shm", "-journal"):
            Path(str(temporary) + suffix).unlink(missing_ok=True)


def main():
    import argparse
    import json

    parser = argparse.ArgumentParser(description="Okestre local database maintenance")
    commands = parser.add_subparsers(dest="command", required=True)
    health = commands.add_parser("health", help="Read-only integrity and feature checks")
    health.add_argument("source")
    backup = commands.add_parser("backup", help="Consistent backup into a new file")
    backup.add_argument("source")
    backup.add_argument("destination")
    recover = commands.add_parser("recover", help="Recover backup into a new file; never overwrite")
    recover.add_argument("source")
    recover.add_argument("destination")
    args = parser.parse_args()
    result = database_health(args.source) if args.command == "health" else copy_database(args.source, args.destination)
    print(json.dumps(result, indent=2))
    return 0 if result["integrity_ok"] and not result["foreign_key_violations"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
