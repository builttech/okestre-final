import os
from datetime import datetime, timezone
from sqlalchemy import ForeignKey, Text, String, DateTime, Boolean, inspect, text
from gitide_server.persistence import create_sqlite_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker

# Configuração do banco de dados SQLite interno do GitIDE.
# Por padrão, os metadados são salvos em um banco de dados global em ~/.gitide/gitide.db
# ou no diretório de dados do aplicativo. Vamos usar um diretório padrão ~/.gitide
DATABASE_DIR = os.path.abspath(os.getenv("GITIDE_DATA_DIR", os.path.expanduser("~/.gitide")))
os.makedirs(DATABASE_DIR, exist_ok=True)
DATABASE_PATH = os.path.join(DATABASE_DIR, "gitide.db")

engine = create_sqlite_engine(DATABASE_PATH)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, expire_on_commit=False, bind=engine)

def utc_now_naive():
    # Existing SQLite DateTime columns use naive UTC. Keep the storage format.
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    pass

from sqlalchemy.ext.hybrid import hybrid_property

class Project(Base):
    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    
    # Mapeia a coluna 'path' para o atributo interno '_path'
    _path: Mapped[str] = mapped_column("path", String(500), nullable=False)
    storage_kind: Mapped[str] = mapped_column(String(16), default="server", server_default="server", nullable=False)
    device_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    root_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    
    git_remote: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now_naive)

    @hybrid_property
    def path(self) -> str:
        if self.storage_kind == "device":
            raise ValueError("device_project_requires_local_bridge")
        val = self._path
        # Se for Linux (POSIX) mas o caminho cadastrado no banco for do Windows, mapeia para /workspace
        if os.name != 'nt':
            if '\\' in val or (len(val) > 1 and val[1] == ':'):
                normalized = val.replace('\\', '/')
                project_name = normalized.split('/')[-1]
                if project_name.lower() == '.workspace':
                    return "/workspace"
                
                possible_path = f"/workspace/{project_name}"
                if os.path.exists(possible_path):
                    return possible_path
                
                # Fallback para caminho relativo
                relative = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", project_name))
                if os.path.exists(relative):
                    return relative
                    
                return possible_path
        return val

    @path.expression
    def path(cls):
        return cls._path

    @path.setter
    def path(self, value: str):
        self._path = value

    # Relacionamentos
    logs: Mapped[list["ActivityLog"]] = relationship(back_populates="project", cascade="all, delete-orphan")
    snapshots: Mapped[list["FileSnapshot"]] = relationship(back_populates="project", cascade="all, delete-orphan")

class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=utc_now_naive)
    action_type: Mapped[str] = mapped_column(String(50), nullable=False)  # FILE_WRITE, FILE_DELETE, SHELL_EXEC, GIT_DEPLOY, etc.
    details: Mapped[str] = mapped_column(Text, nullable=True)  # Informações extras (ex: comando, commit, etc.)

    # Relacionamentos
    project: Mapped["Project"] = relationship(back_populates="logs")
    snapshots: Mapped[list["FileSnapshot"]] = relationship(back_populates="activity_log")

class FileSnapshot(Base):
    __tablename__ = "file_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    filepath: Mapped[str] = mapped_column(String(500), nullable=False)  # Caminho relativo dentro do projeto
    content: Mapped[str] = mapped_column(Text, nullable=False)  # Conteúdo completo do arquivo
    hash: Mapped[str] = mapped_column(String(64), nullable=False)  # Hash SHA256 do conteúdo para deduplicação
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=utc_now_naive)
    activity_log_id: Mapped[int | None] = mapped_column(ForeignKey("activity_logs.id", ondelete="SET NULL"), nullable=True)

    # Relacionamentos
    project: Mapped["Project"] = relationship(back_populates="snapshots")
    activity_log: Mapped["ActivityLog | None"] = relationship(back_populates="snapshots")

class PendingCommand(Base):
    __tablename__ = "pending_commands"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    command: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending, approved, rejected, executed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now_naive)

    # Relacionamento
    project: Mapped["Project"] = relationship()

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(30), default="root", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now_naive)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now_naive)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

# Schema changes are additive and recorded separately from application versions.
SCHEMA_VERSION = 23


def _migrate_project_storage(connection):
    columns = {column["name"] for column in inspect(connection).get_columns("projects")}
    for name, definition in (
        ("storage_kind", "VARCHAR(16) NOT NULL DEFAULT 'server'"),
        ("device_id", "VARCHAR(32)"), ("root_id", "VARCHAR(32)"),
    ):
        if name not in columns:
            connection.execute(text(f"ALTER TABLE projects ADD COLUMN {name} {definition}"))


def migrate_project_storage(bind):
    """Compatibility entry point for older callers; no destructive migration."""
    with bind.begin() as connection:
        _migrate_project_storage(connection)


def initialize_database(bind):
    """Serialize schema upgrades; never silently downgrade a newer database."""
    with bind.begin() as connection:
        # Python's sqlite legacy transaction mode otherwise auto-commits DDL.
        connection.exec_driver_sql("BEGIN IMMEDIATE")
        connection.exec_driver_sql(
            "CREATE TABLE IF NOT EXISTS okestre_schema_migrations "
            "(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)"
        )
        applied = set(connection.exec_driver_sql(
            "SELECT version FROM okestre_schema_migrations"
        ).scalars())
        if applied - set(range(1, SCHEMA_VERSION + 1)):
            raise RuntimeError("Database schema is newer or unsupported; update Okestre.")
        if applied and applied != set(range(1, max(applied) + 1)):
            raise RuntimeError("Database migration history is inconsistent.")
        Base.metadata.create_all(bind=connection)
        if 1 not in applied:
            _migrate_project_storage(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (1, CURRENT_TIMESTAMP)"
            )
        if 2 not in applied:
            for ddl in (
                "CREATE INDEX IF NOT EXISTS ix_okestre_activity_project_action_id "
                "ON activity_logs(project_id, action_type, id)",
                "CREATE INDEX IF NOT EXISTS ix_okestre_activity_project_timestamp "
                "ON activity_logs(project_id, timestamp)",
                "CREATE INDEX IF NOT EXISTS ix_okestre_snapshot_project_filepath_id "
                "ON file_snapshots(project_id, filepath, id)",
                "CREATE INDEX IF NOT EXISTS ix_okestre_snapshot_activity "
                "ON file_snapshots(activity_log_id)",
                "CREATE INDEX IF NOT EXISTS ix_okestre_pending_project_status "
                "ON pending_commands(project_id, status)",
                "CREATE INDEX IF NOT EXISTS ix_okestre_project_device_root "
                "ON projects(device_id, root_id)",
            ):
                connection.exec_driver_sql(ddl)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (2, CURRENT_TIMESTAMP)"
            )

        if 3 not in applied:
            from gitide_server.ai.prompt_registry import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (3, CURRENT_TIMESTAMP)"
            )

        if 4 not in applied:
            from gitide_server.ai.prompt_registry import install_additional
            install_additional(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (4, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 5 and 5 not in applied:
            from gitide_server.ai.knowledge import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (5, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 6 and 6 not in applied:
            from gitide_server.ai.knowledge_vectors import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (6, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 7 and 7 not in applied:
            from gitide_server.ai.observability import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (7, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 8 and 8 not in applied:
            from gitide_server.ai.finops import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (8, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 9 and 9 not in applied:
            from gitide_server.ai.finops import install_cache
            install_cache(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (9, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 10 and 10 not in applied:
            from gitide_server.ai.finops_import import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (10, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 11 and 11 not in applied:
            connection.exec_driver_sql("ALTER TABLE ai_finops_provider_costs ADD COLUMN source TEXT NOT NULL DEFAULT 'json_import'")
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (11, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 12 and 12 not in applied:
            connection.exec_driver_sql("""CREATE TABLE ai_finops_fx (
                project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
                brl_per_usd INTEGER NOT NULL CHECK(brl_per_usd BETWEEN 10000 AND 100000000),
                updated_at TEXT NOT NULL, updated_by INTEGER NOT NULL)""")
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (12, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 13 and 13 not in applied:
            from gitide_server.ai.evaluation import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (13, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 14 and 14 not in applied:
            connection.exec_driver_sql("ALTER TABLE ai_eval_runs ADD COLUMN judge_model TEXT")
            connection.exec_driver_sql("ALTER TABLE ai_eval_runs ADD COLUMN judge_run_id TEXT")
            connection.exec_driver_sql("ALTER TABLE ai_eval_runs ADD COLUMN judge_contract INTEGER")
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (14, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 15 and 15 not in applied:
            connection.exec_driver_sql("ALTER TABLE ai_eval_runs ADD COLUMN rag_mode TEXT")
            connection.exec_driver_sql("ALTER TABLE ai_eval_runs ADD COLUMN rag_index_digest TEXT")
            connection.exec_driver_sql("ALTER TABLE ai_eval_runs ADD COLUMN rag_contract INTEGER")
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (15, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 16 and 16 not in applied:
            connection.exec_driver_sql("ALTER TABLE ai_eval_runs ADD COLUMN duration_ms INTEGER")
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (16, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 17 and 17 not in applied:
            from gitide_server.ai.evaluation_gates import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (17, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 18 and 18 not in applied:
            from gitide_server.ai.evaluation_runtime import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (18, CURRENT_TIMESTAMP)"
            )

        if SCHEMA_VERSION >= 19 and 19 not in applied:
            from gitide_server.ai.agent_studio import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (19, CURRENT_TIMESTAMP)"
            )


        if SCHEMA_VERSION >= 20 and 20 not in applied:
            from gitide_server.ai.agent_memory import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (20, CURRENT_TIMESTAMP)"
            )


        if SCHEMA_VERSION >= 21 and 21 not in applied:
            from gitide_server.ai.agent_episodes import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (21, CURRENT_TIMESTAMP)"
            )


        if SCHEMA_VERSION >= 22 and 22 not in applied:
            from gitide_server.ai.agent_semantic_memory import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (22, CURRENT_TIMESTAMP)"
            )


        if SCHEMA_VERSION >= 23 and 23 not in applied:
            from gitide_server.ai.agent_shared_memory import install
            install(connection)
            connection.exec_driver_sql(
                "INSERT INTO okestre_schema_migrations VALUES (23, CURRENT_TIMESTAMP)"
            )


def init_db():
    initialize_database(engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
