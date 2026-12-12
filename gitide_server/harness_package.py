"""Package coordinator over the existing managed task lifecycle.

Only a consumed human approval may create a package. Each continuation
revalidates its signed revision and waits for the child completion controller.
"""
import re
import uuid

from . import harness_execution as he
from .sdd_tasks import TASK_FILE, DETAILS_FILE, task_readiness
from .workflow_execution import Store, safe_path, digest, RUN_ID
from .project_binding import ProjectBinding

MAX_TASKS = 20
MAX_PACKAGES = 50
MAX_ATTEMPTS = 3


def parse(prompt):
    value = prompt.strip()
    if re.fullmatch(r"/harness-pacote", value, re.I):
        return "start", None
    match = re.fullmatch(r"/harness-continuar[ \t]+([a-f0-9]{32})", value)
    if match:
        return "continue", match[1]
    if re.match(r"^/(?:harness-pacote|harness-continuar)(?:\s|$)", value, re.I):
        raise ValueError("Use /harness-pacote ou /harness-continuar ID_DO_PACOTE.")
    return None, None


def configuration(config):
    return {"provider": config.get("provider"), "model": config.get("model"),
            "tools": sorted(config.get("enabled_tools", []))}


def capture(project, config):
    binding = ProjectBinding.capture(project)
    if binding.workspace is None:
        raise ValueError("Workspace local indisponível.")
    from pathlib import Path
    root = Path(binding.workspace)
    initial = he.planning_revisions(root)
    rows = task_readiness(he.text(root, TASK_FILE), he.text(root, DETAILS_FILE))
    if any(row["ambiguous"] for row in rows):
        raise ValueError("Task List ou Task Details contém IDs ambíguos.")
    pending = {r["code"]: r for r in rows if not r["checked"]}
    if not pending or len(pending) > MAX_TASKS:
        raise ValueError(f"O pacote deve conter de 1 a {MAX_TASKS} tarefas pendentes.")
    known = {r["code"] for r in rows}
    checked = known - pending.keys()
    order, scopes, files = [], {}, {}
    remaining = dict(pending)
    while remaining:
        ready = [code for code, row in remaining.items()
                 if set(row["dependencies"]).issubset(checked | set(order))]
        if not ready:
            raise ValueError("Dependências ausentes ou circulares no pacote.")
        for code in ready:
            prepared = he.prepare(project, code, allow_pending_dependencies=True)
            _, _, approval, revisions = prepared
            if revisions != initial:
                raise ValueError("Planejamento alterado durante preparação do pacote.")
            for path, value in approval["files"].items():
                if path in files and files[path] != value:
                    raise ValueError("Arquivo alterado durante preparação do pacote.")
                files[path] = value
            scopes[code] = {"files": sorted(approval["files"]),
                            "architectures": sorted(approval["architectures"]),
                            "validation": approval["validation"],
                            "dependencies": pending[code]["dependencies"]}
            order.append(code)
            del remaining[code]
    plan = {"project_identity": binding.identity, "plan_revision": digest(initial),
            "order": order, "tasks": scopes, "initial_files": files,
            "configuration": configuration(config)}
    verify(root, initial, files)
    return binding, root, plan, initial


def verify(root, planning, files):
    if he.planning_revisions(root) != planning:
        raise ValueError("Pacote desatualizado: documentos divergentes. Replaneje e aprove novamente.")
    for path, expected in files.items():
        if he.sha(safe_path(root, path)) != expected:
            raise ValueError("Pacote desatualizado: arquivo divergente: " + path)


class PackageStore(Store):
    def __init__(self, root, project_id, user_id, signing_secret):
        super().__init__(root, project_id, user_id, signing_secret)
        self.directory = safe_path(self.root, f".gitide/harness-packages/{self.project_id}/{self.user_id}")

    def _path(self, run_id):
        if not isinstance(run_id, str) or not RUN_ID.fullmatch(run_id):
            raise ValueError("ID de pacote inválido.")
        return safe_path(self.root, f".gitide/harness-packages/{self.project_id}/{self.user_id}/{run_id}.json")

    def save(self, record):
        import json
        if len(json.dumps(record, ensure_ascii=False).encode("utf-8")) > 110000:
            raise ValueError("Limite de persistência do pacote excedido.")
        return super().save(record)

    def current(self, package_id, identity):
        row = self.load(package_id)
        if row.get("project_identity") != identity or row.get("kind") != "harness_package":
            raise ValueError("Identidade de pacote divergente.")
        return row


def create(project, actor, secret, captured):
    binding, root, plan, planning = captured
    with he.LOCK:
        binding.verify(project)
        verify(root, planning, plan["initial_files"])
        store = PackageStore(root, binding.project_id, actor, secret)
        if store.directory.exists() and sum(1 for _ in store.directory.glob("*.json")) >= MAX_PACKAGES:
            raise ValueError("Limite de pacotes atingido.")
        row = {"version": 1, "kind": "harness_package", "id": uuid.uuid4().hex,
               "project_id": binding.project_id, "user_id": actor,
               "project_identity": binding.identity, "approval": plan,
               "planning": planning, "files": dict(plan["initial_files"]),
               "index": 0, "children": {}, "status": "ready"}
        store.save(row)
        return row


def stores(project, actor, secret):
    binding = ProjectBinding.capture(project)
    if binding.workspace is None:
        raise ValueError("Workspace local indisponível.")
    return (binding, PackageStore(binding.workspace, binding.project_id, actor, secret),
            he.RunStore(binding.workspace, binding.project_id, actor, secret))


def _consume_child(row, child, root, scope):
    """Accept only signed changes of the specific authorized child.

    A failed/interrupted child may be retried if only its accounted source
    files changed. All validation evidence is collected again in the retry.
    """
    if child.get("package_id") != row["id"] or child["task"] != row["approval"]["order"][row["index"]]:
        raise ValueError("Execução filha não pertence ao pacote.")
    if child["plan_revision"] != digest(row["planning"]):
        raise ValueError("Revisão de origem da execução filha divergente.")
    planning, files = dict(row["planning"]), dict(row["files"])
    for path, change in child["files"].items():
        if path not in scope["files"] or files.get(path) != change["before_sha256"]:
            raise ValueError("Evidência de arquivo fora do escopo aprovado.")
        files[path] = change["after_sha256"]
    if child.get("issues"):
        raise ValueError("Execução filha contém inconsistências. Replaneje o pacote.")
    if child["status"] == "completed":
        basis = child.get("completion_basis")
        if not basis:
            raise ValueError("Conclusão sem base de evidências.")
        for path, change in child["architectures"].items():
            if (path not in scope["architectures"] or planning.get(path) != change["before_sha256"]
                    or not change.get("history_recorded")):
                raise ValueError("Reconciliação fora do escopo aprovado ou incompleta.")
            planning[path] = change["after_sha256"]
        if basis["planning"] != planning:
            raise ValueError("Base documental da execução filha divergente.")
        if basis["files"] != {p: files[p] for p in scope["files"]}:
            raise ValueError("Base de arquivos da execução filha divergente.")
        if basis["architectures"] != {p: planning[p] for p in scope["architectures"]}:
            raise ValueError("Base arquitetural da execução filha divergente.")
        if child["completion"]["before_sha256"] != planning[TASK_FILE]:
            raise ValueError("Revisão do checklist divergente.")
        planning[TASK_FILE] = child["completion"]["after_sha256"]
        verify(root, planning, files)
        row["planning"], row["files"] = planning, files
        row["index"] += 1
        return
    if child["status"] in {"interrupted", "failed", "awaiting_validation"}:
        if child["architectures"]:
            raise ValueError("Reconciliação parcial exige revisão e nova aprovação.")
        verify(root, planning, files)
        row["files"] = files
        return
    raise ValueError("Conclua ou recupere a revisão de aceite da tarefa atual em Task Details.")


def _final_commands(row):
    # Execute each distinct approved command once on the final revision.
    return list(dict.fromkeys(cmd for code in row["approval"]["order"]
                             for cmd in row["approval"]["tasks"][code]["validation"]))


def _finalize(store, row):
    verify(store.root, row["planning"], row["files"])
    report = he.harness_validation.validate(store.root, require_pending=False)
    if not report["ready"] or report["pending_tasks"] != 0:
        raise ValueError("Validação estrutural final do pacote reprovada.")
    revision = digest([row["planning"], row["files"]])
    # Older checkpoints only recorded structural validation; they are not certified.
    if "final_validation" in row and "results" not in row["final_validation"]:
        row.pop("final_validation")
    final = row.setdefault("final_validation", {
        "pending_tasks": report["pending_tasks"], "checked_count": report["checked_count"],
        "revision": revision, "results": {}, "attempts": {}, "in_flight": None})
    if final["revision"] != revision:
        raise ValueError("Revisão final divergente.")
    commands = _final_commands(row)
    if not commands:
        raise ValueError("Pacote sem validações finais declaradas.")
    if all(final["results"].get(digest(cmd), {}).get("exit_code") == 0 for cmd in commands):
        row["status"] = "completed"
    else:
        row["status"] = "awaiting_final_validation"
    store.save(row)
    return row, None


def final_request(row):
    """The exact command and revision are presented to the human approval service."""
    if row["status"] != "awaiting_final_validation":
        raise ValueError("Pacote indisponível para validação final.")
    final = row["final_validation"]
    for command in _final_commands(row):
        key = digest(command)
        if final["results"].get(key, {}).get("exit_code") != 0:
            if final["attempts"].get(key, 0) >= MAX_ATTEMPTS:
                raise ValueError("Limite de tentativas da validação final; revise o pacote.")
            return {"command": command, "package_id": row["id"],
                    "revision": final["revision"], "purpose": "harness_final_validation"}
    raise ValueError("Nenhum comando pendente.")


def run_final_command(project, actor, secret, package_id, config, approved, dispatch):
    """Run one command after the route consumes the matching human approval.

    Persist the attempt before execution. Missing evidence is never success.
    The active lock covers the actual synchronous command, including cancellation
    of the calling HTTP stream.
    """
    binding, store, _ = stores(project, actor, secret)
    key = (he.workspace_key(store.root), "package:" + package_id)
    with he.LOCK:
        binding.verify(project)
        row = store.current(package_id, binding.identity)
        if row["approval"]["configuration"] != configuration(config):
            raise ValueError("Configuração divergente da aprovação.")
        if any(root == key[0] for root, _ in he.ACTIVE):
            raise ValueError("Existe execução Harness ativa neste workspace.")
        verify(store.root, row["planning"], row["files"])
        if final_request(row) != approved:
            raise ValueError("Autorização de validação desatualizada.")
        final = row["final_validation"]
        command = approved["command"]
        command_id = digest(command)
        final["attempts"][command_id] = final["attempts"].get(command_id, 0) + 1
        final["in_flight"] = command_id
        store.save(row)
        he.ACTIVE[key] = package_id
    try:
        data = dispatch(command)
        if isinstance(data, str):
            import json
            data = json.loads(data)
        with he.LOCK:
            binding.verify(project)
            verify(store.root, row["planning"], row["files"])
            if not isinstance(data, dict) or type(data.get("exit_code")) is not int:
                raise ValueError("Comando sem resultado técnico verificável.")
            final["results"][command_id] = {"exit_code": data["exit_code"],
                                            "result_sha256": digest(data)}
            final["in_flight"] = None
            return _finalize(store, row)[0]
    finally:
        with he.LOCK:
            he.ACTIVE.pop(key, None)


def next_execution(project, actor, secret, package_id, config):
    """Advance exactly one task, only on an explicit user continuation."""
    binding, store, runs = stores(project, actor, secret)
    with he.LOCK:
        row = store.current(package_id, binding.identity)
        if row["approval"]["configuration"] != configuration(config):
            raise ValueError("Provedor, modelo ou ferramentas mudaram. Nova aprovação necessária.")
        if any(root == he.workspace_key(store.root) for root, _ in he.ACTIVE):
            raise ValueError("Existe execução Harness ativa neste workspace.")
        if row["status"] == "completed":
            return _finalize(store, row)
        order = row["approval"]["order"]
        if row["index"] == len(order):
            return _finalize(store, row)
        if row["index"] > len(order):
            raise ValueError("Índice do pacote inválido.")
        code = order[row["index"]]
        attempts = row["children"].get(code, [])
        if attempts and attempts[-1] not in row.get("consumed", []):
            child = runs.current(attempts[-1], binding.identity)
            _consume_child(row, child, store.root, row["approval"]["tasks"][code])
            if child["status"] == "completed":
                row["status"] = "ready"
            else:
                if len(attempts) >= MAX_ATTEMPTS:
                    raise ValueError("Limite de tentativas da tarefa atingido; replaneje.")
                row["status"] = "ready"
            # Persist consumption before attempting the next task. Mark the
            # child as consumed so retries cannot apply the same delta twice.
            row.setdefault("consumed", []).append(child["id"])
            store.save(row)
        if row["index"] == len(order):
            return _finalize(store, row)
        verify(store.root, row["planning"], row["files"])
        code = order[row["index"]]
        scope = row["approval"]["tasks"][code]
        prepared = he.prepare(project, code)
        _, _, task_plan, planning = prepared
        if (planning != row["planning"] or task_plan["files"] != {p: row["files"][p] for p in scope["files"]}
                or task_plan["architectures"] != {p: row["planning"][p] for p in scope["architectures"]}
                or task_plan["validation"] != scope["validation"]):
            raise ValueError("Escopo da próxima tarefa divergente da aprovação.")
        execution = he.Execution(project, actor, secret, prepared, package_id=row["id"])
        try:
            row["children"].setdefault(code, []).append(execution.record["id"])
            row["status"] = "running"
            store.save(row)
        except Exception:
            execution.finish("interrupted")
            raise
        return row, execution


def status(project, actor, secret, package_id):
    binding, store, runs = stores(project, actor, secret)
    with he.LOCK:
        row = store.current(package_id, binding.identity)
        tasks = []
        for code in row["approval"]["order"]:
            attempts = row["children"].get(code, [])
            child = runs.current(attempts[-1], binding.identity) if attempts else None
            tasks.append({"task": code, "status": child["status"] if child else "pending",
                          "run_id": child["id"] if child else None, "attempts": len(attempts)})
        state = row["status"]
        if state == "completed":
            try:
                verify(store.root, row["planning"], row["files"])
                final = row.get("final_validation", {})
                if not all(final.get("results", {}).get(digest(cmd), {}).get("exit_code") == 0
                           for cmd in _final_commands(row)):
                    state = "awaiting_final_validation"
            except (ValueError, OSError):
                state = "stale"
        elif row["index"] < len(tasks) and tasks[row["index"]]["run_id"] and tasks[row["index"]]["run_id"] not in row.get("consumed", []):
            current = tasks[row["index"]]["status"]
            if current == "completed":
                state = "ready_to_continue"
            elif current in {"awaiting_review", "awaiting_reconciliation", "completing"}:
                state = "awaiting_acceptance"
            elif current in {"failed", "interrupted", "awaiting_validation"}:
                state = "retry_required"
        return {"id": row["id"], "status": state, "tasks": tasks,
                "completed": sum(t["status"] == "completed" for t in tasks),
                "total": len(tasks), "updated_at": row["updated_at"],
                "final_validation": row.get("final_validation")}


def list_packages(project, actor, secret):
    binding, store, _ = stores(project, actor, secret)
    with he.LOCK:
        rows, unavailable = [], 0
        if store.directory.exists():
            for index, path in enumerate(store.directory.glob("*.json")):
                if index >= MAX_PACKAGES:
                    raise ValueError("Limite de pacotes atingido.")
                try:
                    rows.append(status(project, actor, secret, path.stem))
                except (ValueError, OSError, KeyError):
                    unavailable += 1
        rows.sort(key=lambda row: (row["updated_at"], row["id"]), reverse=True)
        return {"items": rows, "unavailable": unavailable}
