"""Read-only, bounded references for the selected skill context."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
from typing import Literal

from pydantic import BaseModel, Field, model_validator

MAX_REFERENCES = 8
MAX_TEXT = 12000
MAX_BYTES = 256 * 1024
MAX_RUN_TEXT = 32000
MAX_CATALOG = 400


class ReferenceError(ValueError):
    pass


def valid_relative(value):
    parts = value.split("/")
    if (len(parts) < 2 or parts[0] != ".documents" or
            any(not p or p in (".", "..") or p.startswith(".") or
                any(c in p for c in '\\:<>"|?*') or any(ord(c) < 32 for c in p)
                or p.endswith((" ", ".")) for p in parts[1:])):
        raise ReferenceError("Selecione um caminho relativo dentro de .documents.")
    path = PurePosixPath(value)
    if path.suffix.lower() not in (".md", ".txt") and not (
        len(parts) == 3 and parts[1] == "business-editor" and path.suffix.lower() == ".json"
    ):
        raise ReferenceError("Formato não suportado. Use Markdown, texto ou documento visual salvo.")
    return value


class SkillReference(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    kind: Literal["inline", "document"] = "inline"
    path: str = Field(default="", max_length=500)
    content: str = Field(default="", max_length=MAX_TEXT)
    required: bool = True

    @model_validator(mode="after")
    def validate_reference(self):
        self.title = self.title.strip()
        if not self.title:
            raise ReferenceError("Informe o título da referência.")
        if self.kind == "document":
            valid_relative(self.path)
            if self.content:
                raise ReferenceError("Uma referência vinculada não armazena uma cópia do documento.")
        elif self.path or not self.content.strip():
            raise ReferenceError("Informe o texto da referência, sem caminho de arquivo.")
        return self


class ReferencePreview(BaseModel):
    path: str = Field(max_length=500)


def _linked(path):
    return path.is_symlink() or getattr(path, "is_junction", lambda: False)()


def resolve_path(root, rel):
    valid_relative(rel)
    root = Path(root).resolve(strict=True)
    path = root
    for part in rel.split("/"):
        path = path / part
        if _linked(path):
            raise ReferenceError("Referência por link simbólico ou junction não permitida.")
    docs = root / ".documents"
    if not path.resolve().is_relative_to(docs):
        raise ReferenceError("Documento fora da biblioteca do projeto.")
    if not path.is_file():
        raise ReferenceError("Documento não encontrado no projeto ativo.")
    return path


def _rich_text(raw):
    # The native Tiptap document stores a JSON tree, not Markdown. Preserve
    # readable blocks and table cells without evaluating any HTML or links.
    tree = json.loads(raw)
    if not isinstance(tree, dict) or tree.get("type") != "doc":
        raise ReferenceError("Documento visual inválido.")
    count = 0
    def walk(node, depth=0):
        nonlocal count
        count += 1
        if count > 20000 or depth > 64 or not isinstance(node, dict):
            raise ReferenceError("Documento visual inválido ou muito complexo.")
        kind = node.get("type")
        if kind == "text":
            value = node.get("text")
            if not isinstance(value, str):
                raise ReferenceError("Texto inválido no documento visual.")
            return value
        if kind == "hardBreak":
            return "\n"
        if kind == "horizontalRule":
            return "\n---\n"
        children = node.get("content", [])
        if not isinstance(children, list):
            raise ReferenceError("Documento visual inválido.")
        parts = [walk(child, depth + 1) for child in children]
        if kind == "heading":
            attrs = node.get("attrs") or {}
            level = attrs.get("level", 1) if isinstance(attrs, dict) else 1
            level = level if type(level) is int and 1 <= level <= 6 else 1
            return "#" * level + " " + "".join(parts)
        if kind in ("paragraph", "codeBlock"):
            return "".join(parts)
        if kind == "tableRow":
            return " | ".join(parts)
        if kind in ("listItem", "taskItem"):
            return "- " + "\n".join(parts)
        return "\n".join(parts)
    return walk(tree)


def read_document(root, rel):
    path = resolve_path(root, rel)
    with path.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ReferenceError("Documento excede 256 KiB. Vincule um trecho menor.")
    try:
        content = raw.decode("utf-8-sig")
        if path.suffix.lower() == ".json":
            content = _rich_text(content)
    except (UnicodeError, ValueError, RecursionError) as exc:
        raise ReferenceError("Documento não pôde ser interpretado como texto UTF-8.") from exc
    if not content.strip():
        raise ReferenceError("Documento sem conteúdo textual.")
    if len(content) > MAX_TEXT:
        raise ReferenceError("Documento excede 12.000 caracteres. Vincule um trecho menor.")
    return {"path": rel, "content": content, "sha256": hashlib.sha256(raw).hexdigest(),
            "characters": len(content)}


def catalog(root):
    root = Path(root).resolve(strict=True)
    docs = root / ".documents"
    if _linked(docs) or not docs.is_dir():
        return []
    rows = []
    visited = 0
    for folder, dirs, files in os.walk(docs, followlinks=False):
        base = Path(folder)
        dirs[:] = sorted(d for d in dirs if not d.startswith(".") and not _linked(base / d))
        for name in sorted(files):
            visited += 1
            if visited > 5000 or len(rows) >= MAX_CATALOG:
                return rows
            path = base / name
            rel = path.relative_to(root).as_posix()
            try:
                valid_relative(rel)
                if _linked(path) or not path.is_file():
                    continue
                size = path.stat().st_size
            except (OSError, ReferenceError):
                continue
            rows.append({"path": rel, "bytes": size, "format": "visual" if path.suffix.lower() == ".json" else path.suffix.lower()[1:]})
    return rows


def resolve_references(root, selected):
    """Resolve only selected skills, deduplicating file reads, not provenance."""
    data, trace = [], {}
    cache = {}
    remaining = MAX_RUN_TEXT
    for skill in selected:
        statuses = []
        for row in skill.get("references", []):
            ref = SkillReference.model_validate(row)
            entry = {"title": ref.title, "kind": ref.kind, "path": ref.path}
            try:
                if ref.kind == "inline":
                    content = ref.content
                    source = {"content": content, "sha256": hashlib.sha256(content.encode("utf-8")).hexdigest(), "characters": len(content)}
                else:
                    if ref.path not in cache:
                        cache[ref.path] = read_document(root, ref.path)
                    source = cache[ref.path]
                if source["characters"] > remaining:
                    raise ReferenceError("Limite total de 32.000 caracteres de referências atingido.")
                remaining -= source["characters"]
                data.append({"skill": skill["name"], "scope": skill["scope"], **entry, **source})
                statuses.append({**entry, "status": "loaded", "sha256": source["sha256"], "characters": source["characters"]})
            except (ReferenceError, OSError) as exc:
                reason = str(exc) if isinstance(exc, ReferenceError) else "Não foi possível ler o documento."
                if ref.required:
                    raise ReferenceError(f"/{skill['name']} — {ref.title}: {reason}") from exc
                statuses.append({**entry, "status": "omitted", "reason": reason})
        trace[skill["name"]] = statuses
    return data, trace
