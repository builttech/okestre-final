"""Task syntax shared by the REST API and MCP tools."""
import re
from typing import Optional

TASK_FILE = ".documents/task/task.md"
SDD_TASK_CODE_FRAGMENT = r"TASK-(?:REQ-\d{2,6}|RF-\d{2,6}-\d{1,4}|QA-[A-Z0-9-]+)-\d{3}"
SDD_TASK_CODE_PATTERN = re.compile(rf"\b{SDD_TASK_CODE_FRAGMENT}\b", flags=re.IGNORECASE)
SDD_TASK_LINE_PATTERN = re.compile(rf"^({SDD_TASK_CODE_FRAGMENT})\s*:\s*-?\s*(.+)$", flags=re.IGNORECASE)


def parse_task_line(line: str, line_index: int) -> Optional[dict]:
    checkbox = re.match(r"^\-\s*\[([ xX])\]\s*(.*)", (line or "").strip())
    if not checkbox:
        return None
    task = SDD_TASK_LINE_PATTERN.match(checkbox.group(2).strip())
    if not task:
        return None
    code, title = task.group(1).upper(), task.group(2).strip()
    return {"id": line_index, "line_no": line_index + 1, "code": code,
            "title": title, "text": f"{code}: - {title}", "checked": checkbox.group(1).lower() == "x"}


# Task Details is an accumulated Markdown document, not a second task registry.
_DETAIL_HEADING = re.compile(r"^#[ \t]+(TASK-[A-Z0-9-]+)(?=[ \t\r]|$)[^\r\n]*\r?$", re.M | re.I)
_DETAIL_FIELD = re.compile(r"^[ \t]*-[ \t]+\*\*(.+?):\*\*[ \t]*(.*)$", re.M)


def detail_sections(text: str):
    """Return task blocks and duplicate identifiers without discarding ambiguity."""
    headings = list(_DETAIL_HEADING.finditer(text))
    blocks, duplicates = {}, set()
    for index, heading in enumerate(headings):
        code = heading[1].upper()
        if code in blocks:
            duplicates.add(code)
        else:
            end = headings[index + 1].start() if index + 1 < len(headings) else len(text)
            blocks[code] = text[heading.start():end]
    return blocks, duplicates


def detail_fields(block: str):
    """Extract official fields, allowing multiline Markdown values."""
    matches = list(_DETAIL_FIELD.finditer(block))
    fields, duplicates = {}, set()
    for index, match in enumerate(matches):
        name = match[1]
        end = matches[index + 1].start() if index + 1 < len(matches) else len(block)
        # The document-wide approval footer is not part of the last field.
        value = (match[2] + block[match.end():end]).strip()
        value = re.split(r"^Aprovação única:", value, maxsplit=1, flags=re.M)[0].strip()
        if name in fields:
            duplicates.add(name)
        else:
            fields[name] = value
    return fields, duplicates


def detail_field_issues(block: str, required):
    fields, duplicates = detail_fields(block)
    return ([f"campo ausente ou vazio: {name}" for name in required if not fields.get(name)]
            + [f"campo duplicado: {name}" for name in sorted(duplicates)])


def dependency_issues(graph, known):
    """Validate explicit task references and find cyclic dependency nodes iteratively."""
    issues = []
    nodes = set(graph)
    incoming = {node: 0 for node in nodes}
    followers = {node: set() for node in nodes}
    for node, deps in graph.items():
        for dep in sorted(deps):
            if dep not in known:
                issues.append(f"{node}: dependência inexistente: {dep}.")
            elif dep == node:
                issues.append(f"{node}: dependência da própria tarefa.")
            elif dep in nodes:
                incoming[node] += 1
                followers[dep].add(node)
    ready = [node for node, count in incoming.items() if count == 0]
    while ready:
        for follower in followers[ready.pop()]:
            incoming[follower] -= 1
            if incoming[follower] == 0:
                ready.append(follower)
    blocked = sorted(node for node, count in incoming.items() if count)
    if blocked:
        issues.append("Dependência circular ou bloqueada por ciclo: " + ", ".join(blocked) + ".")
    return issues


DETAILS_FILE = ".documents/task/task.details.md"


def managed_task_codes(details_text):
    """Explicit declarations opt a task into managed completion, not legacy tasks."""
    blocks, duplicates = detail_sections(details_text)
    result = set()
    for code, block in blocks.items():
        fields, _ = detail_fields(block)
        if (re.search(r"^[ \t]*(?:-[ \t]+)?Arquivo autorizado:[ \t]*\S", fields.get("Impacto técnico", ""), re.M | re.I)
                and re.search(r"^[ \t]*(?:-[ \t]+)?Teste obrigatório:[ \t]*\S", fields.get("Validação", ""), re.M | re.I)):
            result.add(code)
    return result | duplicates


def guard_managed_completion(before, after, details, certified_task=None):
    managed = managed_task_codes(details)
    if not managed:
        return
    def checked(source):
        return {row["code"] for i, line in enumerate(source.lstrip("\ufeff").splitlines())
                if (row := parse_task_line(line, i)) and row["checked"]}
    newly_checked = (checked(after) - checked(before)) & managed
    _, duplicates = detail_sections(details)
    if newly_checked & duplicates:
        raise ValueError("Tarefa ambígua: " + ", ".join(sorted(newly_checked & duplicates)))
    if certified_task is not None:
        newly_checked.discard(certified_task)
    if newly_checked:
        raise ValueError("Conclusão gerenciada exige aceite no Completion Controller: " +
                         ", ".join(sorted(newly_checked)))


def task_readiness(task_text, details_text):
    """Project existing checkbox data into planning states; never infer test evidence."""
    rows = [row for i, line in enumerate(task_text.splitlines())
            if (row := parse_task_line(line, i))]
    by_code = {}
    for row in rows:
        by_code.setdefault(row["code"], []).append(row)
    blocks, duplicates = detail_sections(details_text)
    graph = {}
    managed = managed_task_codes(details_text)
    for code, block in blocks.items():
        fields, _ = detail_fields(block)
        graph[code] = sorted({ref.upper() for ref in
                              SDD_TASK_CODE_PATTERN.findall(fields.get("Dependências", ""))})
    for row in rows:
        code = row["code"]
        deps = graph.get(code, [])
        unresolved = [dep for dep in deps if dep == code or
                      len(by_code.get(dep, [])) != 1 or not by_code[dep][0]["checked"]]
        ambiguous = len(by_code[code]) != 1 or code in duplicates
        if ambiguous or unresolved:
            status = "blocked"
        elif row["checked"]:
            status = "checked"
        elif code not in blocks:
            status = "unplanned"
        else:
            status = "dependencies_met"
        row.update(planning_status=status, dependencies=deps,
                   unresolved_dependencies=unresolved, ambiguous=ambiguous,
                   has_details=code in blocks, managed_execution=code in managed,
                   completion_verified=False)
    return rows


def check_task_transition(before, after, details, *, certified_task=None):
    """Guard explicit checkbox completion; retain legacy manual checkbox semantics."""
    guard_managed_completion(before, after, details, certified_task)
    old = {row["line_no"]: row for row in task_readiness(before, details)}
    final = task_readiness(after, details)
    newly_checked = {}
    for row in final:
        previous = old.get(row["line_no"])
        if not row["checked"] or not previous or previous["checked"]:
            continue
        if row["code"] != previous["code"] or row["ambiguous"]:
            raise ValueError("Tarefa ambígua: " + row["code"])
        if row["unresolved_dependencies"]:
            raise ValueError(row["code"] + ": dependências não concluídas: " +
                             ", ".join(row["unresolved_dependencies"]))
        newly_checked[row["code"]] = row["dependencies"]
    issues = dependency_issues(newly_checked, {row["code"] for row in final})
    if issues:
        raise ValueError("; ".join(issues))
