"""Shared page contracts for native and remote contextual assistants."""
from pathlib import PurePosixPath

# label, specialization, saved document roots/files, additional read-only tools
PROFILES = {
    "tab-files": ("Arquivos", "Analise a estrutura e os arquivos de código do workspace.", (), ("git_status", "git_branches")),
    "tab-documents": ("Documentos", "Ajude a estruturar, revisar e resumir documentos salvos.", (".documents/",), ()),
    "tab-project-flow": ("Fluxo do projeto", "Analise etapas, condições, aprovações e consistência do fluxo oficial.", (".documents/flow/",), ()),
    "tab-flowcharts": ("Fluxogramas", "Especialista em Mermaid, processos, conexões, decisões, raias e legibilidade. Proponha melhorias e exemplos Mermaid; não afirme ter alterado o canvas.", (".documents/fluxogramas/",), ()),
    "tab-diagrams": ("Diagramas ER", "Analise entidades, cardinalidades, relacionamentos e normalização.", (".documents/diagramas/",), ()),
    "tab-terminal": ("Terminal", "Explique comandos, erros e alternativas seguras. Não execute comandos.", (), ("git_status",)),
    "tab-git": ("Git", "Analise status, branches e estratégia Git. Não faça commit, push ou alterações.", (), ("git_status", "git_branches")),
    "tab-ops-infra": ("Computer / Ops Infra", "Oriente infraestrutura, diagnóstico e deploy sem acessar ou modificar ambientes.", (".documents/ops-infra/", ".documents/prod-readiness/"), ()),
    "tab-database": ("Banco", "Oriente modelagem, SQL e diagnóstico. Não execute consultas ou solicite credenciais.", (".documents/diagramas/",), ()),
    "tab-tokens": ("Tokens", "Oriente design tokens, consistência visual e acessibilidade.", (".documents/design/", ".documents/dri/"), ()),
    "tab-system-tests": ("Testes E2E", "Elabore cenários de teste, critérios e evidências. Não declare testes executados.", (".documents/test/", ".documents/task/"), ()),
    "tab-qa": ("QA", "Analise anotações de QA, critérios de aceite e hipóteses de causa.", (".documents/test/",), ("qa_get_annotation", "qa_list_annotations")),
    "tab-engineering-metrics": ("Metrics", "Interprete indicadores de engenharia e explique limitações das métricas.", (".documents/task/", ".documents/test/", ".documents/estimativa/"), ()),
    "tab-estimation": ("Estimativas", "Revise esforço, premissas, riscos e cenários Com IA / Sem IA.", (".documents/estimativa/", ".documents/estimativa.md", ".documents/estimativa.json", ".documents/task/"), ()),
    "tab-logs": ("Histórico", "Oriente investigação de alterações e recuperação sem executar rollback.", (), ("git_status",)),
    "tab-sdd": ("Harness", "Revise rastreabilidade, requisitos, arquitetura viva, tasks e planejamento Harness.", (".documents/project-charter.md", ".documents/requirements/", ".documents/functional-requirements/", ".documents/architecture/", ".documents/design/", ".documents/dri/", ".documents/task/", ".documents/estimativa/", ".discovery/saida/"), ()),
    "tab-discovery": ("Discovery", "Analise fontes de descoberta e extraia requisitos e dúvidas.", (".discovery/saida/",), ()),
    "tab-settings": ("Configurações", "Oriente configuração, Skills, parâmetros, referências, workflows e provedores. Não solicite segredos.", (), ()),
}
TEXT_SUFFIXES = {".md", ".markdown", ".mmd", ".txt", ".json", ".yaml", ".yml", ".py", ".js", ".ts", ".tsx", ".jsx", ".css", ".html", ".sql", ".toml", ".xml", ".csv"}
BLOCKED = {".git", ".gitide", ".env", ".ssh", "node_modules", ".venv", ".venv-sdk", "credentials", "secrets", "tokens", "workflow-runs"}


def contextual_read_allowed(page, relative):
    """Lexical scope check; the actual reader must still enforce filesystem safety."""
    if not isinstance(relative, str) or not relative or len(relative) > 2000:
        return False
    parts = relative.split("/")
    if any(not part or part in (".", "..") or part.endswith((" ", ".")) or
           any(c in part for c in '\\:<>"|?*') or any(ord(c) < 32 for c in part) for part in parts):
        return False
    _, _, roots, _ = PROFILES[page]
    if page != "tab-files" and not any(relative.startswith(prefix) if prefix.endswith("/") else relative == prefix for prefix in roots):
        return False
    lower = [part.casefold() for part in parts]
    if any(part in BLOCKED or part in {"outputs", ".okestre", ".okestre-local", "dist", "build", "tmp", "venv"} or
           part.startswith((".env", ".venv", ".okestre-")) or
           any(word in part for word in ("credential", "secret", "password", "private_key", "api_key", "apikey")) for part in lower):
        return False
    return PurePosixPath(relative).suffix.lower() in TEXT_SUFFIXES
