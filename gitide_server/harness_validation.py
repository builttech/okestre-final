"""Conservative structural checks of the live Harness package, not semantic approval."""
import json
import re
from pathlib import Path

MAX_BYTES = 2_000_000
MAX_DOCS = 400
MAX_TOTAL_BYTES = 16_000_000
from .sdd_tasks import (parse_task_line, detail_sections, detail_fields,
                        detail_field_issues, dependency_issues, SDD_TASK_CODE_PATTERN)


def validate(root, *, require_pending=True):
    from .workflow_execution import safe_path
    from .skill_workflows import WorkflowError
    issues = []
    checked = []
    total_bytes = 0
    root = Path(root).resolve(strict=True)

    def read(relative):
        nonlocal total_bytes
        try:
            path = safe_path(root, relative)
            if not path.is_file():
                raise ValueError("ausente")
            remaining = min(MAX_BYTES, MAX_TOTAL_BYTES - total_bytes)
            if remaining <= 0 or path.stat().st_size > remaining:
                raise ValueError("excede o limite")
            with path.open("rb") as stream:
                data = stream.read(remaining + 1)
            if len(data) > remaining:
                raise ValueError("excede o limite")
            total_bytes += len(data)
            text = data.decode("utf-8-sig")
            if not text.strip():
                raise ValueError("vazio")
            checked.append(relative)
            return text
        except (ValueError, OSError, WorkflowError):
            issues.append(relative + ": ausente, vazio, inválido ou inacessível.")
            return ""

    def documents(folder, pattern):
        try:
            path = safe_path(root, folder)
            if not path.is_dir():
                raise ValueError("missing")
            names = []
            for index, entry in enumerate(path.iterdir()):
                if index >= 5000 or len(names) >= MAX_DOCS:
                    raise ValueError("too many")
                if re.fullmatch(pattern, entry.name):
                    names.append(entry.name)
            if not names:
                raise ValueError("empty")
            return sorted(names)
        except (ValueError, OSError):
            issues.append(folder + ": nenhum conjunto válido de documentos ou limite excedido.")
            return []

    read(".documents/project-charter.md")
    reqs = {}
    for name in documents(".documents/requirements", r"REQ-\d{4,}-[^/]+\.md"):
        number = name.split("-")[1]
        text = read(".documents/requirements/" + name)
        if number in reqs:
            issues.append("REQ duplicado: REQ-" + number)
        reqs[number] = text
        if text and not re.search(r"^#\s+REQ-" + number + r"\b", text, re.M):
            issues.append(name + ": identificação do REQ não encontrada.")
    rfs = set()
    parents = set()
    for name in documents(".documents/functional-requirements", r"RF-\d{4,}-\d{2,}-[^/]+\.md"):
        _, parent, sub, _ = name.split("-", 3)
        identifier = f"RF-{parent}-{sub}"
        text = read(".documents/functional-requirements/" + name)
        if identifier in rfs:
            issues.append("RF duplicado: " + identifier)
        rfs.add(identifier)
        parents.add(parent)
        if parent not in reqs:
            issues.append(identifier + ": REQ pai ausente.")
        if text and not re.search(r"^#\s+" + identifier + r"\b", text, re.M):
            issues.append(name + ": identificação do RF não encontrada.")
    for parent in sorted(set(reqs) - parents):
        issues.append("REQ-" + parent + ": sem RF vinculado pelo identificador.")
    from .native_harness import _template
    def architecture(relative, identifier, template):
        text = read(relative)
        if text:
            if not re.search(r"^#\s+" + re.escape(identifier) + r"\b", text, re.M):
                issues.append(relative + ": ID de arquitetura inválido.")
            headings = re.findall(r"^## \d+\. .+$", _template(template)[0], re.M)
            for heading in headings:
                match = re.search(r"^" + re.escape(heading) + r"\s*\n(.*?)(?=^#{1,2}\s|\Z)", text, re.M | re.S)
                if not match or not match[1].strip():
                    issues.append(relative + ": seção ausente ou vazia: " + heading)
        return text

    global_arch = architecture(".documents/architecture/architecture.md", "ARC-0000", "architecture.md")
    modules = {}
    for name in documents(".documents/architecture/modules", r"ARC-\d{4,}-[^/]+\.md"):
        identifier = "-".join(name.split("-")[:2])
        if identifier == "ARC-0000" or identifier in modules:
            issues.append("ID de arquitetura modular reservado ou duplicado: " + identifier)
        modules[identifier] = architecture(".documents/architecture/modules/" + name, identifier, "architecture-module.md")
        if not re.search(r"\b" + re.escape(identifier) + r"\b", global_arch):
            issues.append(identifier + ": ausente no catálogo de arquitetura global.")
    task_list = read(".documents/task/task.md")
    details = read(".documents/task/task.details.md")
    pending = []
    seen = set()
    for index, line in enumerate(task_list.splitlines()):
        if not re.match(r"^\s*-\s*\[[ xX]\]", line):
            continue
        task = parse_task_line(line, index)
        if task is None:
            issues.append(f"Task List: identificador ou título inválido na linha {index + 1}.")
            continue
        identifier = task["code"]
        if identifier in seen:
            issues.append(identifier + ": duplicado na Task List.")
            continue
        seen.add(identifier)
        if not task["checked"]:
            pending.append(identifier)
    blocks, duplicates = detail_sections(details)
    for identifier in sorted(duplicates):
        issues.append(identifier + ": duplicado em Task Details.")
    fields = re.findall(r"^- \*\*(.+?):\*\*", _template("task.details.md")[0], re.M)
    graph = {}
    if not seen or (require_pending and not pending):
        issues.append("Task List: nenhuma tarefa pendente rastreável." if require_pending else
                      "Task List: nenhuma tarefa rastreável.")
    estimate = read(".documents/estimativa/estimativas.json")
    mirror = read(".documents/estimativa.json")
    read(".documents/estimativa.md")
    items = {}
    for label, raw in (("Store de estimativas", estimate), ("Espelho de estimativas", mirror)):
        if raw:
            try:
                data = json.loads(raw)
                if not isinstance(data, dict):
                    raise ValueError("not object")
                if label.startswith("Store"):
                    if not isinstance(data.get("items"), dict):
                        raise ValueError("missing items")
                    items = data["items"]
            except (ValueError, TypeError):
                issues.append(label + ": JSON ou estrutura inválida.")
    for identifier in pending:
        block = blocks.get(identifier, "")
        if not block:
            issues.append(identifier + ": sem seção em Task Details.")
        else:
            issues.extend(identifier + ": " + issue for issue in detail_field_issues(block, fields))
            values, _ = detail_fields(block)
            graph[identifier] = {ref.upper() for ref in SDD_TASK_CODE_PATTERN.findall(values.get("Dependências", ""))}
        match = re.match(r"TASK-(RF-\d+-\d+)-", identifier)
        if match and match[1] not in rfs:
            issues.append(identifier + ": RF associado ausente.")
        linked = set(re.findall(r"\bARC-\d{4,}\b", block)) - {"ARC-0000"}
        if not linked or not linked.issubset(modules):
            issues.append(identifier + ": vincule a arquitetura modular existente.")
        if match and linked and not any(re.search(r"\b" + re.escape(match[1]) + r"\b", modules.get(arc, "")) for arc in linked):
            issues.append(identifier + ": RF não vinculado à arquitetura modular.")
        item = items.get(identifier)
        if not isinstance(item, dict) or any(
                type(item.get(field)) not in (int, float) or not 0 < item[field] < 100000
                for field in ("manual_hours", "ai_hours")):
            issues.append(identifier + ": estimativa Sem IA / Com IA ausente ou inválida.")
    issues.extend(dependency_issues(graph, seen))
    return {"ready": not issues, "issues": issues[:100], "issue_count": len(issues),
            "checked_count": len(checked), "pending_tasks": len(pending),
            "scope": "estrutura do pacote vivo; não certifica conteúdo, escopo, aprovação ou execução"}
