"""First-party Harness skills. Templates are loaded from the installed tool, not the active project's files."""
import re
import hashlib
from pathlib import Path
from . import skill_workflows

COMMAND = "harness-preparar"
VERSION = 2
TEMPLATES = Path(__file__).resolve().parent / "templates"
ARTIFACTS = (
    ("harness-tap", "TAP", "project-charter.md", ".documents/project-charter.md"),
    ("harness-req", "Requisitos macro", "REQ-01-template.md", ".documents/requirements/REQ-0001-titulo.md"),
    ("harness-rf", "Requisitos funcionais", "RF-01-01-template.md", ".documents/functional-requirements/RF-0001-01-titulo.md"),
    ("harness-architecture", "Arquitetura do projeto", "architecture.md", ".documents/architecture/architecture.md"),
    ("harness-module-architecture", "Arquitetura modular", "architecture-module.md", ".documents/architecture/modules/ARC-0001-modulo.md"),
    ("harness-tasks", "Task List", "task.md", ".documents/task/task.md"),
    ("harness-task-details", "Task Details", "task.details.md", ".documents/task/task.details.md"),
    ("harness-e2e-list", "Test List", "test.md", ".documents/test/test.md"),
    ("harness-e2e-details", "Test Details", "test.details.md", ".documents/test/test.details.md"),
)
ESTIMATE = ("harness-estimativa", "Estimativa", None, ".documents/estimativa/estimativas.json")
RULES = """CONTRATO NATIVO HARNESS Okestre (versão 2):
O projeto e workspace são vinculados pelo runtime, não pelo texto do usuário ou do modelo. Nunca tente outro ID ou workspace. Consulte Discovery em .discovery/saida somente para leitura, preserve fontes e não invente dados. TAP → REQs macro → RFs detalhados → Arquitetura global e modular → Task List → Task Details → Estimativa → aprovação única.
Este contrato substitui a sequência antiga Design/DRI; preserve os arquivos históricos como fontes, sem exigir ou gerar novos Design/DRI. Se o fluxo ativo divergir, informe a necessidade de revisão; não o sobrescreva. REQ tem seis seções; RF concentra regras, UX, estados, permissões e critérios BDD. Preserve IDs REQ/RF/TASK históricos. Novos IDs: REQ-0001, RF-0001-01, TASK-RF-0001-01-001. Arquitetura única ARC-0000 em .documents/architecture/architecture.md; um ARC-NNNN-slug.md por módulo em .documents/architecture/modules, com ID estável e referência no catálogo global. Leia a arquitetura e o código existente antes de atualizar. Separe estado atual e plano; preserve decisões e histórico, atualize pontualmente o mesmo documento, não duplique por task. Após execução e testes, reconcilie as arquiteturas afetadas com evidência real. Task Details vincula REQ, RF, ARC, testes e atualização documental. Para a execução gerenciada opcional /harness-executar TASK-ID, declare uma linha Arquivo autorizado: caminho/arquivo por arquivo em Impacto técnico; uma linha Teste obrigatório: comando por teste e Compilação obrigatória: comando quando aplicável em Validação. Não invente comandos nem autorizações; preserve o fluxo legado quando não houver escopo executável aprovado. Preencha todas as seções; use 'Não aplicável — motivo' ou 'Pendente — informação faltante', nunca fatos inventados. Preserve tarefas concluídas; não marque novas como concluídas.
Para estimar utilize a funcionalidade Estimativas/Act IA (pricing/generate), não invente ou sobrescreva o store ou espelhos. O contrato por task aberta contém id, complexity (low/medium/high), task_type (implementation/correction/adjustment), technical_area (frontend/backend/fullstack/infra/qa/docs/general), manual_hours e ai_hours positivos, rationale concreta de pelo menos 20 caracteres. A ferramenta calcula totais, custos, snapshots e histórico; preserve items, closed_snapshots, runs e history. Não declare estimativa salva sem retorno real.
Testes E2E usam TEST-E2E-001 e mesmos IDs na lista e detalhes. Status: Não executado, Em execução, Aprovado, Reprovado, Bloqueado. Só [x] com execução e evidência real.
A aprovação única do pacote é separada: "Aprovado executar o pacote Harness". Não peça aprovações intermediárias nem execute código, deploy ou testes por inferência de autorização. A Skill não amplia permissões. Se estiver em consulta, apresente propostas; para preparar arquivos use /harness-preparar com escopo explícito. A geração documental nativa não executa código nem altera estimativas; use Estimativas para completar o pacote."""


def _template(name):
    data = (TEMPLATES / name).read_bytes()
    if len(data) > 64_000:
        raise ValueError("Template nativo excede o limite.")
    return data.decode("utf-8-sig").replace("\r\n", "\n"), hashlib.sha256(data).hexdigest()


def catalog():
    rows = [{"name": COMMAND, "title": "Preparação do pacote Harness", "scope": "native",
             "version": VERSION, "activation": "manual", "path": None, "template": None}]
    for name, title, template, path in (*ARTIFACTS, ESTIMATE):
        rows.append({"name": name, "title": title, "scope": "native", "version": VERSION,
                     "activation": "contextual", "path": path, "template": template,
                     "sha256": _template(template)[1] if template else None})
    return rows


def applies(prompt, page=None, workflow=None):
    return page in {"tab-sdd", "tab-estimation", "tab-system-tests", "tab-qa"} or (workflow and workflow.get("mode") == "harness") or bool(
        re.search(r"\b(?:harness|tap|reqs?|rfs?|dri|ri-\d+|task(?:s| list| details)?|qa-[a-z0-9]+|requisitos?|tarefas?|estimativa(?:s)?|test(?:es)? e2e)\b",
                  prompt, re.I))


def explicit(prompt):
    return bool(re.match(r"^/harness-preparar(?:\s|$)", prompt.strip()))


def context(prompt="", page=None, workflow=None):
    if not applies(prompt, page, workflow):
        return ""
    blocks = [RULES]
    for _, _, template, path in ARTIFACTS:
        data, sha = _template(template)
        blocks.append(f"\nTEMPLATE OFICIAL: {template} → {path} (SHA-256 {sha})\n{data}")
    return "\n\n" + "\n".join(blocks)


def plan():
    steps = [{"title": title, "instructions": instructions} for title, instructions in skill_workflows.HARNESS_STEPS]
    steps[-1]["instructions"] = ("Prepare Task List e Task Details conforme os templates oficiais. "
        "Não escreva estimativas: a funcionalidade Estimativas gera e sincroniza o store. "
        "Relate o que falta e não solicite aprovação enquanto houver lacunas.")
    return {"name": COMMAND, "mode": "harness", "steps": steps, "native": True}


def trace():
    return {"name": COMMAND, "scope": "native", "reason": "manual", "matched": [], "references": []}


def validate_write(root, args, stage, tool):
    """Validate prospective native preparation writes before delegating to existing VCS."""
    path = skill_workflows.check_write(root, args.get("filepath"), stage, tool)
    relative = args["filepath"]
    if relative.startswith(".documents/estimativa"):
        raise ValueError("Use a funcionalidade Estimativas; o store e espelhos são geridos pelo Act IA.")
    if path.exists() and path.stat().st_size > 2_000_000:
        raise ValueError("Documento existente excede o limite de validação nativa.")
    old = path.read_text(encoding="utf-8") if path.exists() else ""
    if tool == "patch_file":
        target = args.get("target_content")
        if not isinstance(target, str) or not target or old.count(target) != 1:
            raise ValueError("Patch nativo exige um único trecho existente.")
        proposed = old.replace(target, args.get("replacement_content", ""), 1)
    else:
        proposed = args.get("content")
    if not isinstance(proposed, str) or not proposed.strip() or len(proposed) > 500_000:
        raise ValueError("Documento vazio ou fora do limite.")
    if re.search(r"\{\{[^{}]+\}\}", proposed):
        raise ValueError("Preencha os placeholders do template oficial.")
    template = None
    if relative.endswith("/project-charter.md"):
        template = "project-charter.md"
    elif "/requirements/" in relative:
        template = "REQ-01-template.md"
    elif "/functional-requirements/" in relative:
        template = "RF-01-01-template.md"
    elif relative == ".documents/architecture/architecture.md":
        template = "architecture.md"
        if not re.search(r"^#\s+ARC-0000\b", proposed, re.M):
            raise ValueError("Arquitetura global exige ARC-0000.")
    elif "/architecture/modules/" in relative:
        template = "architecture-module.md"
        identifier = path.name.split("-", 2)[0] + "-" + path.name.split("-", 2)[1]
        if identifier == "ARC-0000" or not re.search(r"^#\s+" + re.escape(identifier) + r"\b", proposed, re.M):
            raise ValueError("ID de arquitetura modular inválido.")
        if any(p.name != path.name for p in path.parent.glob(identifier + "-*.md")):
            raise ValueError("ID de arquitetura modular duplicado.")
    elif relative.endswith("/task.details.md"):
        template = "task.details.md"
    if template in ("REQ-01-template.md", "RF-01-01-template.md"):
        identifier = re.match(r"(REQ-\d{4,}|RF-\d{4,}-\d{2,})-", path.name)
        if not identifier or not re.search(r"^#\s+" + re.escape(identifier[1]) + r"(?:\s|:|$)", proposed, re.M):
            raise ValueError("O ID do título deve coincidir com o nome do arquivo.")
    if relative.endswith("/task.md"):
        from .sdd_tasks import parse_task_line
        def tasks(text):
            rows = []
            for index, line in enumerate(text.splitlines()):
                if re.match(r"^\s*-\s*\[[ xX]\]", line):
                    item = parse_task_line(line, index)
                    if item is None:
                        raise ValueError("Task List contém um identificador inválido.")
                    rows.append(item)
            if len({item["code"] for item in rows}) != len(rows):
                raise ValueError("Task List contém identificadores duplicados.")
            return {item["code"]: (item["checked"], item["title"]) for item in rows}
        before, after = tasks(old), tasks(proposed)
        if not after or any(code not in after or after[code][0] != item[0] or
                            (item[0] and after[code] != item) for code, item in before.items()):
            raise ValueError("Task List inválida: preserve IDs e status existentes.")
        if any(checked or not re.fullmatch(r"TASK-(?:RF-\d{4,}-\d{2,}|QA-[A-Z0-9-]+)-\d{3}", code)
               for code, (checked, _) in after.items() if code not in before):
            raise ValueError("Novas tasks devem usar IDs RF/QA válidos e permanecer abertas.")
    if template:
        source, _ = _template(template)
        if template == "task.details.md":
            from .sdd_tasks import detail_sections, detail_field_issues, SDD_TASK_CODE_PATTERN
            previous, _ = detail_sections(old)
            updated, duplicates = detail_sections(proposed)
            if not updated or not set(previous).issubset(updated):
                raise ValueError("Preserve as seções anteriores e informe os IDs oficiais.")
            if duplicates:
                raise ValueError("IDs duplicados no documento.")
            fields = re.findall(r"^- \*\*(.+?):\*\*", source, re.M)
            for code, block in updated.items():
                if previous.get(code) != block:
                    if not SDD_TASK_CODE_PATTERN.fullmatch(code):
                        raise ValueError("Task Details: identificador inválido: " + code)
                    issues = detail_field_issues(block, fields)
                    if issues:
                        raise ValueError("Task Details incompleto: " + code + ": " + "; ".join(issues))
            return
        candidates = [proposed]
        headings = re.findall(r"^#{2,3}\s+\d+(?:\.\d+)?\.?\s+.+$", source, re.M)
        for block in candidates:
            missing = [heading for heading in headings if heading not in block.splitlines()]
            if missing:
                raise ValueError("Template incompleto: " + ", ".join(missing[:6]))
