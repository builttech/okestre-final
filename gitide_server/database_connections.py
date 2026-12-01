"""Project-scoped database access shared by the workspace and native AI."""
import asyncio
import json
import secrets
import ssl
import threading
from contextlib import closing

import psycopg2
import pymysql
import sqlglot
from pglast import parse_sql
from pglast.stream import RawStream
from sqlalchemy.engine import make_url

from gitide_server.database_cloud import CloudDatabases
from gitide_server.integrations import sql_level

SCHEMA_SQL = """SELECT table_schema, table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'mysql', 'performance_schema', 'sys')
ORDER BY table_schema, table_name, ordinal_position LIMIT 200"""


class ConnectionError(ValueError):
    """Safe messages only; driver exceptions must not be sent to the UI or model."""


class DatabaseConnections:
    def __init__(self, store):
        self.store = store
        self.locks = {}
        with store.connect() as db:
            db.execute("CREATE TABLE IF NOT EXISTS database_vault (kind TEXT, id TEXT, data BLOB NOT NULL, PRIMARY KEY(kind,id))")
        self.cloud = CloudDatabases(self)

    def write(self, kind, key, data):
        encrypted = self.store.cipher.encrypt(json.dumps(data).encode())
        with self.store.connect() as db:
            db.execute("INSERT OR REPLACE INTO database_vault VALUES (?,?,?)", (kind, key, encrypted))

    def read(self, kind, key):
        with self.store.connect() as db:
            row = db.execute("SELECT data FROM database_vault WHERE kind=? AND id=?", (kind, key)).fetchone()
        if not row:
            raise ConnectionError("Conexão não encontrada. Conecte o banco novamente.")
        return json.loads(self.store.cipher.decrypt(row[0]))

    def delete(self, kind, key):
        with self.store.connect() as db:
            db.execute("DELETE FROM database_vault WHERE kind=? AND id=?", (kind, key))

    @staticmethod
    def public(value):
        return {k: value[k] for k in ("id", "name", "provider", "database", "remote_project", "ai_enabled", "mode") if k in value}

    def list(self, owner, project_id, ai=False):
        with self.store.connect() as db:
            values = [json.loads(self.store.cipher.decrypt(r[0])) for r in db.execute("SELECT data FROM database_vault WHERE kind='connections'")]
        return [self.public(v) for v in values if v["owner"] == owner and v["project_id"] == project_id
                and (not ai or v["ai_enabled"])]

    def get(self, key, owner, project_id, ai=False):
        value = self.read("connections", key)
        if value["owner"] != owner or value["project_id"] != project_id or (ai and not value["ai_enabled"]):
            raise ConnectionError("Conexão não autorizada para este usuário, projeto ou agente.")
        return value

    def save_direct(self, data, owner, project_id):
        provider = data.get("provider")
        if provider not in {"postgresql", "mysql"}:
            raise ConnectionError("Escolha PostgreSQL ou MySQL.")
        name = str(data.get("name", "")).strip()
        if not 1 <= len(name) <= 100:
            raise ConnectionError("Informe um nome de até 100 caracteres.")
        value = dict(id=secrets.token_hex(16), owner=owner, project_id=project_id, provider=provider,
                     name=name, mode="direct", ai_enabled=data.get("ai_enabled", True) is True)
        if data.get("url"):
            try:
                url = make_url(data["url"])
                if url.drivername not in ({"postgres", "postgresql", "postgresql+psycopg2"} if provider == "postgresql" else {"mysql", "mysql+pymysql"}):
                    raise ValueError()
                if set(url.query) - {"sslmode", "ssl"}:
                    raise ConnectionError("Use uma URL sem parâmetros extras; a conexão usa TLS verificado.")
                value.update(host=url.host, port=url.port or (5432 if provider == "postgresql" else 3306),
                             database=url.database, username=url.username, password=url.password or "")
            except ConnectionError:
                raise
            except Exception:
                raise ConnectionError("URL de conexão inválida para o provedor escolhido.") from None
        else:
            value.update({k: data.get(k) for k in ("host", "database", "username", "password")})
            try:
                value["port"] = int(data.get("port") or (5432 if provider == "postgresql" else 3306))
            except (ValueError, TypeError):
                raise ConnectionError("Porta inválida.") from None
        for field in ("host", "database", "username", "password"):
            if not isinstance(value[field], str) or not value[field] or len(value[field]) > (4096 if field == "password" else 255) or "\x00" in value[field]:
                raise ConnectionError("Preencha host, banco, usuário e senha válidos.")
        if not 1 <= value["port"] <= 65535 or any(c in value["host"] for c in "/\\ \r\n"):
            raise ConnectionError("Host ou porta inválidos.")
        value["local_no_tls"] = data.get("local_no_tls") is True
        if value["local_no_tls"] and value["host"] not in {"127.0.0.1", "::1", "localhost"}:
            raise ConnectionError("A opção sem TLS é exclusiva para bancos locais.")
        self._query(value, "SELECT 1 AS connected")
        self.write("connections", value["id"], value)
        return self.public(value)

    def save_cloud(self, data, owner, project_id):
        key = data.get("authorization_id", "")
        with self.locks.setdefault(key, threading.RLock()):
            return self._save_cloud(data, owner, project_id)

    def _save_cloud(self, data, owner, project_id):
        key = data.get("authorization_id", "")
        status = self.cloud.status(key, owner, project_id)
        if status["status"] != "ready":
            raise ConnectionError("Conclua a autorização antes de selecionar o banco.")
        remote = next((p for p in status["projects"] if p["id"] == data.get("remote_project")), None)
        if not remote:
            raise ConnectionError("Selecione um projeto autorizado pelo provedor.")
        account = self.read("accounts", key)
        value = dict(id=secrets.token_hex(16), owner=owner, project_id=project_id, provider=account["provider"],
                     account_id=key, mode="oauth", name=remote["name"][:100], remote_project=remote["id"],
                     ai_enabled=data.get("ai_enabled", True) is True)
        self._query(value, "SELECT 1 AS connected")
        self.write("connections", value["id"], value)
        self.cloud.pending.pop(key, None)
        return self.public(value)

    def remove(self, key, owner, project_id):
        value = self.get(key, owner, project_id)
        with self.locks.setdefault(key, threading.RLock()):
            self.delete("connections", key)
            if value.get("account_id"):
                self.delete("accounts", value["account_id"])

    def toggle(self, key, owner, project_id, enabled):
        with self.locks.setdefault(key, threading.RLock()):
            value = self.get(key, owner, project_id)
            if not isinstance(enabled, bool):
                raise ConnectionError("Informe se o acesso da IA está ativo.")
            value["ai_enabled"] = enabled
            self.write("connections", key, value)
            return self.public(value)

    def query(self, key, owner, project_id, query, ai=False):
        with self.locks.setdefault(key, threading.RLock()):
            value = self.get(key, owner, project_id, ai)
            return self._query(value, query)

    def _query(self, value, query):
        if not isinstance(query, str) or len(query.encode()) > 32000:
            raise ConnectionError("A consulta deve ter até 32 KB.")
        try:
            check = query
            if value["provider"] == "mysql":
                parsed = sqlglot.parse(query, read="mysql")
                if len(parsed) != 1 or parsed[0] is None:
                    raise ValueError()
                check = parsed[0].sql(dialect="postgres", unsupported_level=sqlglot.ErrorLevel.RAISE)
            if sql_level(check) != "read":
                raise ValueError()
        except Exception:
            raise ConnectionError("Somente SELECT de leitura é permitido. Escrita, funções não autorizadas e múltiplas instruções são bloqueadas.") from None
        try:
            if value["mode"] == "oauth":
                normalized = RawStream()(parse_sql(query)[0].stmt)
                query = f"SELECT * FROM ({normalized}) AS okestre_read LIMIT 201"
                if value["provider"] == "supabase":
                    tool, args = "execute_sql", {"project_id": value["remote_project"], "query": query}
                else:
                    tool, args = "run_sql", {"project_id": value["remote_project"], "sql": query}
                result = asyncio.run(self.cloud.call(value["account_id"], tool, args))
                return self.bounded(result)
            args = dict(host=value["host"], port=value["port"], user=value["username"], password=value["password"], connect_timeout=8)
            if value["provider"] == "postgresql":
                args.update(dbname=value["database"], sslmode="disable" if value["local_no_tls"] else "verify-full")
                if not value["local_no_tls"]:
                    args["sslrootcert"] = "system"
                with closing(psycopg2.connect(**args)) as connection:
                    connection.set_session(readonly=True, autocommit=False)
                    with connection.cursor() as cursor:
                        cursor.execute("SET LOCAL statement_timeout = '15s'")
                        cursor.execute("SET LOCAL lock_timeout = '3s'")
                        cursor.execute(query)
                        result = self.rows(cursor)
                    connection.rollback()
                    return result
            args.update(database=value["database"], read_timeout=20, write_timeout=8, autocommit=False,
                        local_infile=False, charset="utf8mb4")
            if not value["local_no_tls"]:
                args["ssl"] = ssl.create_default_context()
            with closing(pymysql.connect(**args)) as connection:
                with connection.cursor() as cursor:
                    cursor.execute("SET SESSION MAX_EXECUTION_TIME=15000")
                    cursor.execute("START TRANSACTION READ ONLY")
                    cursor.execute(query)
                    result = self.rows(cursor)
                connection.rollback()
                return result
        except Exception:
            raise ConnectionError("Não foi possível consultar o banco. Confira credenciais ou autorização, TLS, rede e privilégios de leitura. Reconecte se a autorização expirou.") from None

    @staticmethod
    def rows(cursor):
        columns = [c[0] for c in cursor.description or []]
        rows = cursor.fetchmany(201)
        return DatabaseConnections.bounded(dict(columns=columns, rows=[list(r) for r in rows[:200]], truncated=len(rows) > 200))

    @staticmethod
    def bounded(result):
        if isinstance(result, list):
            result = dict(rows=result[:200], truncated=len(result) > 200)
        if isinstance(result, dict) and isinstance(result.get("rows"), list):
            result = dict(result, rows=result["rows"][:200], truncated=bool(result.get("truncated")) or len(result["rows"]) > 200)
        encoded = json.dumps(result, default=str, ensure_ascii=False)
        if len(encoded.encode()) > 65536:
            return {"truncated": True, "detail": "Resultado acima de 64 KB. Selecione menos colunas ou use LIMIT."}
        return json.loads(encoded)

    def agent_tools(self, owner):
        def listing(db, project, args):
            return {"connections": self.list(owner, project.id, ai=True)}
        def schema(db, project, args):
            return self.query(args["connection_id"], owner, project.id, SCHEMA_SQL, ai=True)
        def query(db, project, args):
            return self.query(args["connection_id"], owner, project.id, args["query"], ai=True)
        return {"list_database_connections": listing, "database_schema": schema, "query_database": query}
