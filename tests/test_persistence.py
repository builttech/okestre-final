"""Local persistence, schema evolution and non-destructive backup contracts."""
from contextlib import closing
import sqlite3

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from gitide_server.database import ActivityLog, FileSnapshot, PendingCommand, Project, SCHEMA_VERSION, initialize_database
from gitide_server.persistence import create_sqlite_engine, database_health, copy_database


@pytest.fixture
def local_db(tmp_path):
    path = tmp_path / "core.db"
    engine = create_sqlite_engine(path)
    try:
        initialize_database(engine)
        yield path, engine
    finally:
        engine.dispose()


def test_connection_policy_and_schema(local_db):
    path, engine = local_db
    for _ in range(2):
        with engine.connect() as db:
            assert db.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"
            assert db.exec_driver_sql("PRAGMA busy_timeout").scalar() == 5000
            assert db.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
            assert db.exec_driver_sql("PRAGMA synchronous").scalar() == 2
            assert list(db.exec_driver_sql("SELECT version FROM okestre_schema_migrations ORDER BY version").scalars()) == list(range(1, SCHEMA_VERSION + 1))
        engine.dispose()
    assert "ix_okestre_activity_project_action_id" in {i["name"] for i in inspect(engine).get_indexes("activity_logs")}
    assert database_health(path)["integrity_ok"]


def test_additive_upgrade_preserves_old_data(tmp_path):
    path = tmp_path / "legacy.db"
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""
          CREATE TABLE projects (id INTEGER PRIMARY KEY, name VARCHAR(100) UNIQUE NOT NULL,
            path VARCHAR(500) NOT NULL, git_remote VARCHAR(500), created_at DATETIME);
          INSERT INTO projects VALUES(17,'old','legacy-folder',NULL,'2025-01-01');
        """)
    engine = create_sqlite_engine(path)
    try:
        initialize_database(engine)
        initialize_database(engine)
        with Session(engine) as db:
            project = db.get(Project, 17)
            assert project.name == "old"
            assert project.storage_kind == "server"
            assert project.device_id is None
            assert project.root_id is None
            assert project._path == "legacy-folder"
    finally:
        engine.dispose()


def test_unknown_schema_fails_without_downgrade(local_db):
    _, engine = local_db
    with engine.begin() as db:
        db.execute(text("INSERT INTO okestre_schema_migrations VALUES (:version, CURRENT_TIMESTAMP)"), {"version": SCHEMA_VERSION + 1})
    with pytest.raises(RuntimeError, match="newer"):
        initialize_database(engine)
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT MAX(version) FROM okestre_schema_migrations").scalar() == SCHEMA_VERSION + 1


def test_foreign_keys_and_project_removal(local_db):
    _, engine = local_db
    with Session(engine) as db:
        db.add(ActivityLog(project_id=999, action_type="TEST", details="orphan"))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        project = Project(name="sample", path="project")
        db.add(project)
        db.flush()
        log = ActivityLog(project_id=project.id, action_type="TEST", details="test")
        db.add(log)
        db.flush()
        db.add(FileSnapshot(project_id=project.id, filepath="a.md", content="text", hash="abc", activity_log_id=log.id))
        db.add(PendingCommand(project_id=project.id, command="test"))
        db.commit()
        db.delete(project)
        db.commit()
        assert db.query(ActivityLog).count() == 0
        assert db.query(FileSnapshot).count() == 0
        assert db.query(PendingCommand).count() == 0


def test_wal_reader_does_not_block_writer(local_db):
    _, engine = local_db
    with engine.connect() as reader, engine.begin() as writer:
        reader.exec_driver_sql("BEGIN")
        assert reader.exec_driver_sql("SELECT COUNT(*) FROM projects").scalar() == 0
        writer.exec_driver_sql("INSERT INTO projects(name,path,created_at) VALUES('new','project',CURRENT_TIMESTAMP)")
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM projects").scalar() == 1


def test_online_backup_and_recovery_preserve_committed_wal(local_db, tmp_path):
    path, engine = local_db
    target = tmp_path / "backup.db"
    restored = tmp_path / "recovered.db"
    with engine.connect() as db:
        db.exec_driver_sql("PRAGMA wal_autocheckpoint=0")
        db.exec_driver_sql("INSERT INTO projects(name,path,created_at) VALUES('committed','folder',CURRENT_TIMESTAMP)")
        db.commit()
        assert (tmp_path / "core.db-wal").exists()
        assert copy_database(path, target)["integrity_ok"]
        with pytest.raises(FileExistsError):
            copy_database(path, target)
        db.exec_driver_sql("UPDATE projects SET name='changed'")
        db.commit()
        assert copy_database(target, restored)["integrity_ok"]
    with closing(sqlite3.connect(restored)) as db:
        assert db.execute("SELECT name FROM projects").fetchone() == ("committed",)
        assert db.execute("PRAGMA journal_mode").fetchone()[0] == "delete"
    assert database_health(path)["foreign_key_violations"] == 0


def test_health_reports_legacy_orphans_without_destroying_them(local_db):
    path, engine = local_db
    with closing(sqlite3.connect(path)) as db:
        db.execute("PRAGMA foreign_keys=OFF")
        db.execute("INSERT INTO activity_logs(project_id,action_type,timestamp) VALUES(999,'LEGACY',CURRENT_TIMESTAMP)")
        db.commit()
    health = database_health(path)
    assert health["integrity_ok"]
    assert health["foreign_key_violations"] == 1
    assert isinstance(health["fts5_available"], bool)
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM activity_logs").scalar() == 1


def test_schema_upgrade_is_atomic(tmp_path, monkeypatch):
    import gitide_server.database as core
    path = tmp_path / "atomic.db"
    engine = create_sqlite_engine(path)
    original = core._migrate_project_storage

    def interrupted(connection):
        original(connection)
        raise RuntimeError("simulated interruption")

    try:
        monkeypatch.setattr(core, "_migrate_project_storage", interrupted)
        with pytest.raises(RuntimeError, match="simulated"):
            initialize_database(engine)
        assert not inspect(engine).has_table("okestre_schema_migrations")
        assert not inspect(engine).has_table("projects")
        monkeypatch.setattr(core, "_migrate_project_storage", original)
        initialize_database(engine)
        assert inspect(engine).has_table("projects")
    finally:
        engine.dispose()


def test_backup_rejects_stale_sidecars(local_db, tmp_path):
    path, _ = local_db
    target = tmp_path / "backup.db"
    sidecar = tmp_path / "backup.db-wal"
    sidecar.write_bytes(b"preserve")
    with pytest.raises(FileExistsError):
        copy_database(path, target)
    assert sidecar.read_bytes() == b"preserve"
    assert not target.exists()
