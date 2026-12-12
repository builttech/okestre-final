"""Bounded, signed lifecycle for explicitly managed Harness task runs.

The task plan is data, not authorization. The existing human approval service
must authorize the exact revision. A provider final message is not completion.
"""
import hashlib
import json
import re
import threading
import uuid
from pathlib import Path

from . import harness_architecture as architecture, harness_validation
from .ai.policy import file_path, PolicyError
from .project_binding import ProjectBinding
from .sdd_tasks import (TASK_FILE, DETAILS_FILE, SDD_TASK_CODE_PATTERN,
                        detail_sections, detail_fields, task_readiness)
from .workflow_execution import Store, safe_path, digest, RUN_ID

LOCK = threading.RLock()
ACTIVE = {}


def workspace_key(root):
    import os
    return os.path.normcase(str(Path(root).resolve(strict=True)))

MAX_FILES = 32
MAX_COMMANDS = 12
MAX_RUNS = 200
MAX_EVIDENCE = 100
COMMAND = "/harness-executar"


def parse(prompt):
    if not re.match(r"^/harness-executar(?:\s|$)", prompt.strip(), re.I):
        return None
    match = re.fullmatch(r"/harness-executar[ \t]+(\S+)", prompt.strip(), re.I)
    if not match or not SDD_TASK_CODE_PATTERN.fullmatch(match[1]):
        raise ValueError("Use /harness-executar seguido do ID exato da tarefa.")
    return match[1].upper()


def sha(path):
    if not path.exists():
        return "missing"
    if not path.is_file() or path.stat().st_nlink > 1 or path.stat().st_size > 2_000_000:
        raise ValueError("Arquivo fora do limite de evidência.")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def text(root, relative):
    path = safe_path(root, relative)
    if sha(path) == "missing":
        raise ValueError("Documento ausente: " + relative)
    return path.read_text(encoding="utf-8-sig")


def declarations(value, label):
    return list(dict.fromkeys(match.strip() for match in re.findall(
        r"^[ \t]*(?:-[ \t]+)?" + re.escape(label) + r":[ \t]*(.+)$", value, re.M | re.I)
        if match.strip()))


def planning_revisions(root):
    revisions = {TASK_FILE: sha(safe_path(root, TASK_FILE)),
                 DETAILS_FILE: sha(safe_path(root, DETAILS_FILE))}
    for folder, pattern in (("requirements", "REQ-*.md"), ("functional-requirements", "RF-*.md"),
                            ("architecture/modules", "ARC-*.md")):
        directory = safe_path(root, ".documents/" + folder)
        for path in sorted(directory.glob(pattern)):
            relative = path.relative_to(root).as_posix()
            revisions[relative] = sha(safe_path(root, relative))
            if len(revisions) > 800:
                raise ValueError("Pacote excede o limite de revisões.")
    for relative in (".documents/project-charter.md", architecture.GLOBAL,
                     ".documents/estimativa/estimativas.json", ".documents/estimativa.json",
                     ".documents/estimativa.md"):
        revisions[relative] = sha(safe_path(root, relative))
    if len(json.dumps(revisions, ensure_ascii=False).encode("utf-8")) > 60000:
        raise ValueError("Pacote excede o limite de evidência persistida.")
    return revisions


def prepare(project, code, *, allow_pending_dependencies=False):
    """Resolve a single task, exact write scope and validation commands."""
    binding = ProjectBinding.capture(project)
    if binding.workspace is None:
        raise ValueError("Execução gerenciada exige workspace local acessível pelo runtime.")
    root = Path(binding.workspace)
    report = harness_validation.validate(root)
    if not report["ready"]:
        raise ValueError("Pacote Harness inválido: " + "; ".join(report["issues"][:5]))
    task_text, details_text = text(root, TASK_FILE), text(root, DETAILS_FILE)
    rows = [row for row in task_readiness(task_text, details_text) if row["code"] == code]
    if (len(rows) != 1 or rows[0]["checked"] or rows[0]["ambiguous"] or
            (not allow_pending_dependencies and rows[0]["planning_status"] != "dependencies_met")):
        raise ValueError("Tarefa inexistente, já marcada, ambígua ou com dependências pendentes.")
    blocks, duplicates = detail_sections(details_text)
    if code in duplicates or code not in blocks:
        raise ValueError("Task Details ambíguo ou ausente.")
    fields, _ = detail_fields(blocks[code])
    paths = declarations(fields.get("Impacto técnico", ""), "Arquivo autorizado")
    tests = declarations(fields.get("Validação", ""), "Teste obrigatório")
    builds = declarations(fields.get("Validação", ""), "Compilação obrigatória")
    if not paths or len(paths) > MAX_FILES or not tests or len(tests) + len(builds) > MAX_COMMANDS:
        raise ValueError("Declare Arquivo autorizado: caminho em Impacto técnico e Teste obrigatório: comando em Validação; use Compilação obrigatória: comando quando aplicável.")
    files = {}
    for relative in paths:
        path = file_path(root, relative)
        canonical = path.relative_to(root).as_posix()
        if canonical.casefold().startswith((".documents/", ".discovery/")):
            raise ValueError("Documentos Harness são reconciliados separadamente.")
        files[canonical] = sha(path)
    commands = {}
    for kind, entries in (("test", tests), ("build", builds)):
        for command in entries:
            if len(command) > 1000 or any(ord(c) < 32 for c in command):
                raise ValueError("Comando de validação inválido.")
            if command in commands and commands[command] != kind:
                raise ValueError("Comando duplicado com finalidades diferentes.")
            commands[command] = kind
    identifiers = set(re.findall(r"\bARC-\d{4,}\b", fields.get("Identificação", "")))
    identifiers.add("ARC-0000")
    if len(identifiers) < 2 or len(identifiers) > 16:
        raise ValueError("Vincule arquiteturas modulares em Identificação.")
    arcs = {}
    for identifier in sorted(identifiers):
        doc = architecture.read(root, identifier)
        if doc["sha256"] == "missing":
            raise ValueError("Arquitetura ausente: " + identifier)
        arcs[doc["filepath"]] = doc["sha256"]
    revisions = planning_revisions(root)
    approval = {"project_identity": binding.identity, "task": code,
                "plan_revision": digest(revisions), "files": files, "architectures": arcs,
                "validation": commands}
    return binding, root, approval, revisions


class RunStore(Store):
    """Reuse existing authenticated, atomic checkpoint envelope."""
    def __init__(self, root, project_id, user_id, signing_secret):
        super().__init__(root, project_id, user_id, signing_secret)
        self.directory = safe_path(self.root, f".gitide/harness-runs/{self.project_id}/{self.user_id}")

    def _path(self, run_id):
        if not isinstance(run_id, str) or not RUN_ID.fullmatch(run_id):
            raise ValueError("ID de execução inválido.")
        return safe_path(self.root, f".gitide/harness-runs/{self.project_id}/{self.user_id}/{run_id}.json")


    def current(self, run_id, identity):
        with LOCK:
            record = self.load(run_id)
            if record.get("project_identity") != identity:
                raise ValueError("Identidade divergente.")
            if record.get("status") in {"running", "validating", "reconciling"} and (
                    ACTIVE.get((workspace_key(self.root), record["task"])) != record["id"]):
                record = dict(record, status="interrupted")
            return record

    def for_task(self, code, identity):
        if not SDD_TASK_CODE_PATTERN.fullmatch(code):
            raise ValueError("ID de tarefa inválido.")
        rows, unavailable = [], 0
        with LOCK:
            if self.directory.exists():
                for index, path in enumerate(self.directory.glob("*.json")):
                    if index >= MAX_RUNS:
                        raise ValueError("Limite de execuções Harness atingido.")
                    try:
                        record = self.current(path.stem, identity)
                    except (ValueError, OSError, KeyError):
                        unavailable += 1
                        continue
                    if record["task"] == code:
                        rows.append(record)
        rows.sort(key=lambda row: (row.get("updated_at", 0), row["id"]), reverse=True)
        return {"items": rows[:10], "unavailable": unavailable, "total": len(rows)}


class Execution:
    def __init__(self, project, actor, signing_secret, prepared, *, package_id=None):
        self.binding, self.root, self.approval, self.revisions = prepared
        self.binding.verify(project)
        self.store = RunStore(self.root, self.binding.project_id, actor, signing_secret)
        self.key = (workspace_key(self.root), self.approval["task"])
        self.expected = {**self.approval["files"], **self.approval["architectures"]}
        self.record = {"version": 1, "id": uuid.uuid4().hex,
                       "project_id": self.binding.project_id, "user_id": actor,
                       "project_identity": self.binding.identity, "task": self.approval["task"],
                       "plan_revision": self.approval["plan_revision"], "status": "running",
                       "files": {}, "commands": [], "architectures": {},
                       "issues": [], "provider_run_id": None}
        if package_id is not None:
            self.record["package_id"] = package_id
        with LOCK:
            if any(root == workspace_key(self.root) for root, _ in ACTIVE):
                raise ValueError("Já existe execução ativa para esta tarefa.")
            if self.store.directory.exists() and sum(1 for _ in self.store.directory.glob("*.json")) >= MAX_RUNS:
                raise ValueError("Limite de execuções Harness atingido.")
            self.verify_revisions()
            self.store.save(self.record)
            ACTIVE[self.key] = self.record['id']

    def verify_revisions(self):
        planned = {p: self.expected.get(p, h) for p, h in self.revisions.items()}
        if planning_revisions(self.root) != planned:
            raise ValueError("Revisão divergente: pacote documental.")
        for relative, expected in self.expected.items():
            if sha(safe_path(self.root, relative)) != expected:
                raise ValueError("Revisão divergente: " + relative)

    def before(self, project, name, args):
        self.binding.verify(project)
        self.verify_revisions()
        if name == "read_file":
            return None
        if len(self.record["commands"]) + len(self.record["files"]) + len(self.record["architectures"]) >= MAX_EVIDENCE:
            raise PolicyError("harness_evidence_limit", "Limite de evidências atingido.")
        if name in {"write_file", "patch_file"}:
            path = file_path(self.root, args.get("filepath"))
            relative = path.relative_to(self.root).as_posix()
            if relative not in self.expected:
                raise PolicyError("harness_scope", "Arquivo não autorizado no planejamento aprovado.")
            if relative in self.approval["architectures"]:
                if not self.tests_passed():
                    raise PolicyError("harness_reconciliation", "Execute as validações obrigatórias antes de reconciliar a arquitetura.")
                if name != "patch_file":
                    raise PolicyError("harness_reconciliation", "Preserve a arquitetura existente com patch pontual.")
                from .native_harness import validate_write
                validate_write(self.root, dict(args, filepath=relative), 1, name)
            elif self.record["architectures"]:
                raise PolicyError("harness_reconciliation", "Não altere código após iniciar reconciliação; inicie nova execução com revisão atualizada.")
            return (name, relative, self.expected[relative])
        if name == "execute_command":
            command = args.get("command")
            if command not in self.approval["validation"]:
                raise PolicyError("harness_scope", "Comando não autorizado no planejamento aprovado.")
            return (name, command, None)
        raise PolicyError("harness_scope", "Ferramenta não autorizada na execução Harness gerenciada.")

    def tests_passed(self):
        # Last outcome for each exact command, after the most recent source write.
        passed = {}
        for item in self.record["commands"]:
            if item["generation"] == self.record.get("generation", 0):
                passed[item["command_sha256"]] = item["exit_code"] == 0
        return all(passed.get(hashlib.sha256(command.encode()).hexdigest()) is True
                   for command in self.approval["validation"])

    def after(self, token, result):
        if token is None:
            return
        try:
            data = json.loads(result) if isinstance(result, str) else result
        except ValueError:
            data = {}
        if not isinstance(data, dict) or data.get("status") == "pending_approval":
            return
        name, value, before = token
        if name == "execute_command":
            self.record["status"] = "validating"
            code = data.get("exit_code")
            if type(code) is int:
                self.record["commands"].append({
                    "command_sha256": hashlib.sha256(value.encode()).hexdigest(),
                    "kind": self.approval["validation"][value], "exit_code": code,
                    "generation": self.record.get("generation", 0),
                    "result_sha256": digest(data)})
        else:
            current = sha(safe_path(self.root, value))
            self.record["status"] = "reconciling" if value in self.approval["architectures"] else "running"
            if current != before:
                self.expected[value] = current
                is_arc = value in self.approval["architectures"]
                target = self.record["architectures"] if is_arc else self.record["files"]
                baseline = self.approval["architectures" if is_arc else "files"][value]
                target[value] = {"before_sha256": baseline, "after_sha256": current}
                if type(data.get("snapshot_id")) is int:
                    target[value]["snapshot_id"] = data["snapshot_id"]
                if not is_arc:
                    self.record["generation"] = self.record.get("generation", 0) + 1
                if data.get("status") != "success":
                    self.record["issues"].append("Escrita alterou arquivo sem confirmação de sucesso: " + value)
        self.store.save(self.record)

    def reconcile_history(self):
        """Record verified technical facts only in architectures explicitly edited."""
        if not any(row["before_sha256"] != row["after_sha256"]
                   for row in self.record["files"].values()):
            return False
        changed = [p for p, row in self.record["architectures"].items()
                   if row["before_sha256"] != row["after_sha256"]]
        if not changed:
            return False
        for relative in changed:
            identifier = "ARC-0000" if relative == architecture.GLOBAL else "-".join(
                Path(relative).name.split("-")[:2])
            doc = architecture.read(self.root, identifier)
            if doc["sha256"] != self.expected[relative]:
                raise ValueError("Arquitetura alterada externamente.")
            history = "## 16. Histórico" if identifier == "ARC-0000" else "## 15. Histórico"
            if doc["content"].splitlines().count(history) != 1:
                raise ValueError("Histórico arquitetural ausente ou ambíguo.")
            marker = "Execução Harness " + self.record["id"]
            if marker in doc["content"]:
                raise ValueError("Evidência duplicada.")
            lines = ["", "### " + marker, "",
                     "- Tarefa: " + self.record["task"],
                     "- Revisão aprovada: " + self.record["plan_revision"],
                     "- Arquivos alterados no escopo:"]
            for path, row in sorted(self.record["files"].items()):
                if row["before_sha256"] != row["after_sha256"]:
                    lines.append("  - " + json.dumps(path, ensure_ascii=False) + ": " +
                                 row["before_sha256"] + " → " + row["after_sha256"])
            lines.append("- Validações declaradas: códigos de saída zero na revisão registrada.")
            lines.append("- Registro factual; aceite funcional e revisão de impacto ainda pendentes.")
            source = doc["content"]
            match = re.search(r"^" + re.escape(history) + r"[^\S\n]*$", source, re.M)
            if not match:
                raise ValueError("Histórico inválido.")
            # Insert at end of the history section, without altering other sections.
            suffix = source[match.end():]
            next_section = re.search(r"^#{1,2}[ \t]+", suffix, re.M)
            end = match.end() + (next_section.start() if next_section else len(suffix))
            updated = source[:end].rstrip() + "\n" + "\n".join(lines) + "\n\n" + source[end:]
            saved = architecture.write(self.root, identifier, updated, doc["sha256"])
            self.expected[relative] = saved["sha256"]
            self.record["architectures"][relative]["after_sha256"] = saved["sha256"]
            self.record["architectures"][relative]["history_recorded"] = True
            self.store.save(self.record)
        return True

    def finish(self, outcome, provider_run_id=None):
        with LOCK:
            try:
                self.record["provider_run_id"] = provider_run_id
                try:
                    self.verify_revisions()
                except (ValueError, OSError):
                    self.record["issues"].append("Revisão externa ou alteração por comando não reconciliada.")
                if outcome != "final":
                    self.record["status"] = "interrupted" if outcome == "interrupted" else "failed"
                elif self.record["issues"] or not self.tests_passed():
                    self.record["status"] = "awaiting_validation"
                else:
                    try:
                        recorded = self.reconcile_history()
                    except (ValueError, OSError):
                        recorded = False
                        self.record["issues"].append("Reconciliação automática do histórico interrompida; revise as arquiteturas.")
                    self.record["status"] = "awaiting_review" if recorded else "awaiting_reconciliation"
                # Seal the complete final revision, including unchanged files and arcs.
                if self.record["status"] in {"awaiting_review", "awaiting_reconciliation"} and not self.record["issues"]:
                    self.verify_revisions()
                    self.record["completion_basis"] = {
                        "planning": planning_revisions(self.root),
                        "files": {p: self.expected[p] for p in self.approval["files"]},
                        "architectures": {p: self.expected[p] for p in self.approval["architectures"]},
                        "validation": {hashlib.sha256(c.encode()).hexdigest(): k
                                       for c, k in self.approval["validation"].items()},
                    }
                    if len(json.dumps(self.record, ensure_ascii=False).encode("utf-8")) > 110000:
                        self.record.pop("completion_basis")
                        self.record["issues"].append("Evidência excede limite de certificação.")
                        self.record["status"] = "awaiting_validation"
                self.store.save(self.record)
                return self.record
            finally:
                ACTIVE.pop(self.key, None)


def _completion_basis(store, record, *, task_digest=None):
    basis = record.get("completion_basis")
    if not isinstance(basis, dict) or record.get("issues"):
        raise ValueError("Execução sem evidência final íntegra; execute novamente.")
    planning = dict(basis["planning"])
    if task_digest is not None:
        planning[TASK_FILE] = task_digest
    if planning_revisions(store.root) != planning:
        raise ValueError("Planejamento alterado após a execução.")
    for relative, expected in {**basis["files"], **basis["architectures"]}.items():
        if sha(safe_path(store.root, relative)) != expected:
            raise ValueError("Arquivo alterado após a execução: " + relative)
    latest = {}
    for item in record["commands"]:
        if item["generation"] == record.get("generation", 0):
            latest[item["command_sha256"]] = item["exit_code"]
    if not basis["validation"] or not any(k == "test" for k in basis["validation"].values()):
        raise ValueError("Testes obrigatórios ausentes.")
    if any(latest.get(h) != 0 for h in basis["validation"]):
        raise ValueError("Validações obrigatórias não aprovadas.")
    for relative, row in record["architectures"].items():
        if row["before_sha256"] != row["after_sha256"] and not row.get("history_recorded"):
            raise ValueError("Histórico arquitetural incompleto.")
    return basis


def _completion_view(store, record):
    if record["status"] not in {"awaiting_review", "awaiting_reconciliation"}:
        raise ValueError("Execução não está disponível para aceite.")
    basis = _completion_basis(store, record)
    report = harness_validation.validate(store.root)
    if not report["ready"]:
        raise ValueError("Pacote Harness inválido: " + "; ".join(report["issues"][:5]))
    details = text(store.root, DETAILS_FILE)
    rows = [r for r in task_readiness(text(store.root, TASK_FILE), details) if r["code"] == record["task"]]
    if len(rows) != 1 or rows[0]["checked"] or rows[0]["planning_status"] != "dependencies_met":
        raise ValueError("Tarefa já marcada, ambígua ou bloqueada.")
    blocks, duplicates = detail_sections(details)
    if record["task"] in duplicates or record["task"] not in blocks:
        raise ValueError("Task Details inválido.")
    fields, _ = detail_fields(blocks[record["task"]])
    criteria = {key: fields.get(key, "") for key in ("Aceite", "Definition of Done")}
    if not all(criteria.values()):
        raise ValueError("Critérios de aceite ou DoD ausentes.")
    return {"run_id": record["id"], "task": record["task"],
            "revision": digest(record), "criteria": criteria,
            "architectures": {p: {"sha256": h, "reconciled": bool(
                record["architectures"].get(p, {}).get("history_recorded"))}
                for p, h in basis["architectures"].items()},
            "changed_files": sorted(p for p, row in record["files"].items()
                                    if row["before_sha256"] != row["after_sha256"])}


def completion_preview(store, identity, run_id):
    with LOCK:
        record = store.current(run_id, identity)
        if any(root == workspace_key(store.root) for root, _ in ACTIVE):
            raise ValueError("Existe execução ativa neste workspace.")
        if record["status"] == "completing":
            return {"run_id": run_id, "task": record["task"], "recovery": True,
                    "revision": record["completion"]["review_revision"]}
        return _completion_view(store, record)


def _checkbox_bytes(store, record):
    from .sdd_tasks import parse_task_line, check_task_transition
    path = safe_path(store.root, TASK_FILE)
    raw = path.read_bytes()
    source = raw.decode("utf-8")
    lines = source.splitlines(keepends=True)
    matches = [i for i, line in enumerate(lines)
               if (row := parse_task_line(line.lstrip("\ufeff"), i)) and row["code"] == record["task"]]
    if len(matches) != 1:
        raise ValueError("Identificador da tarefa ambíguo.")
    index = matches[0]
    if parse_task_line(lines[index].lstrip("\ufeff"), index)["checked"]:
        raise ValueError("Tarefa já marcada fora da certificação.")
    lines[index] = re.sub(r"\[ \]", "[x]", lines[index], count=1)
    updated = "".join(lines)
    check_task_transition(source.lstrip("\ufeff"), updated.lstrip("\ufeff"), text(store.root, DETAILS_FILE), certified_task=record["task"])
    return path, raw, updated


def complete(store, identity, run_id, revision, accepted, impacts, note):
    """Authenticated human review; signed intent permits idempotent crash recovery.

    The process lock does not constitute an OS sandbox or cross-process lock.
    """
    with LOCK:
        record = store.current(run_id, identity)
        if any(root == workspace_key(store.root) for root, _ in ACTIVE):
            raise ValueError("Existe execução ativa neste workspace.")
        if record["status"] == "completed":
            if record["completion"]["review_revision"] != revision:
                raise ValueError("Revisão de aceite divergente.")
            return record
        if record["status"] != "completing":
            view = _completion_view(store, record)
            if revision != view["revision"]:
                raise ValueError("Revisão de aceite desatualizada.")
            if set(accepted) != set(view["criteria"]) or any(v is not True for v in accepted.values()):
                raise ValueError("Confirme todos os critérios de aceite e Definition of Done.")
            if set(impacts) != set(view["architectures"]):
                raise ValueError("Revise todas as arquiteturas vinculadas.")
            for path, arc in view["architectures"].items():
                decision = impacts[path]
                if arc["reconciled"]:
                    if decision != "reconciled":
                        raise ValueError("Confirme a reconciliação de " + path)
                elif decision != "no_impact":
                    raise ValueError("Justifique ausência de impacto em " + path)
            if not isinstance(note, str) or not 10 <= len(note.strip()) <= 2000:
                raise ValueError("Informe justificativa de aceite e impacto (10 a 2000 caracteres).")
            from .ai.policy import redact, credential_values
            if redact(note, credential_values()) != note:
                raise ValueError("Justificativa contém informações protegidas.")
            path, raw, updated = _checkbox_bytes(store, record)
            before, after = hashlib.sha256(raw).hexdigest(), hashlib.sha256(updated.encode("utf-8")).hexdigest()
            if before != record["completion_basis"]["planning"][TASK_FILE] or before == after:
                raise ValueError("Task List alterada ou inválida.")
            import time
            record["completion"] = {"review_revision": revision, "actor": store.user_id,
                                    "accepted": dict(accepted), "impacts": dict(impacts),
                                    "note": note.strip(), "at": int(time.time()),
                                    "before_sha256": before, "after_sha256": after}
            record["status"] = "completing"
            # Durable intent first: a crash between the two atomic writes is recoverable.
            store.save(record)
        intent = record["completion"]
        if intent["review_revision"] != revision or intent["actor"] != store.user_id:
            raise ValueError("Revisão de recuperação divergente.")
        path = safe_path(store.root, TASK_FILE)
        current = sha(path)
        if current not in {intent["before_sha256"], intent["after_sha256"]}:
            raise ValueError("Task List divergiu do registro de conclusão; revisão manual necessária.")
        _completion_basis(store, record, task_digest=current)
        if current == intent["before_sha256"]:
            path, raw, updated = _checkbox_bytes(store, record)
            if hashlib.sha256(raw).hexdigest() != current or hashlib.sha256(updated.encode("utf-8")).hexdigest() != intent["after_sha256"]:
                raise ValueError("Transição de conclusão divergente.")
            architecture.atomic(path, updated)
        if sha(path) != intent["after_sha256"]:
            raise ValueError("Falha na confirmação da Task List.")
        record["status"] = "completed"
        store.save(record)
        return record
