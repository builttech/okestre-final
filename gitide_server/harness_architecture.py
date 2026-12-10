"""Live architecture documents, scoped to one canonical project root."""
import hashlib
import os
import re
import threading
import unicodedata
from pathlib import Path
from tempfile import NamedTemporaryFile

from .workflow_execution import safe_path
from .native_harness import _template

GLOBAL = ".documents/architecture/architecture.md"
MODULES = ".documents/architecture/modules"
PATTERN = re.compile(r"ARC-(\d{4,})-([a-z0-9][a-z0-9_-]{0,79})\.md")
LOCK = threading.RLock()
MAX = 500_000

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def path_for(root, identifier):
    if identifier == "ARC-0000":
        return safe_path(root, GLOBAL)
    if not re.fullmatch(r"ARC-\d{4,}", identifier):
        raise ValueError("ID de arquitetura inválido.")
    matches = [row for row in catalog(root) if row["id"] == identifier]
    if len(matches) != 1:
        raise ValueError("Arquitetura modular inexistente ou duplicada.")
    return safe_path(root, matches[0]["filepath"])

def catalog(root):
    directory = safe_path(root, MODULES)
    rows = [{"id":"ARC-0000","title":"Arquitetura do projeto","filepath":GLOBAL}]
    seen = {"ARC-0000"}
    if directory.is_dir():
        for p in sorted(directory.iterdir()):
            match = PATTERN.fullmatch(p.name)
            if not match:continue
            identifier = "ARC-" + match[1]
            if identifier in seen:raise ValueError("ID de arquitetura duplicado: "+identifier)
            target = safe_path(root, MODULES+"/"+p.name)
            if not target.is_file() or target.stat().st_nlink > 1 or target.stat().st_size > MAX:
                raise ValueError("Arquivo de arquitetura inválido.")
            seen.add(identifier)
            first = target.read_text(encoding="utf-8-sig").splitlines()[0:1]
            rows.append({"id":identifier,"title":first[0].lstrip("# ") if first else identifier,"filepath":MODULES+"/"+p.name})
    return rows

def template(identifier, title):
    source = _template("architecture.md" if identifier=="ARC-0000" else "architecture-module.md")[0]
    return source.replace("{{ARC_ID}}",identifier).replace("{{MODULO}}",title)

def read(root, identifier):
    p = path_for(root, identifier)
    if not p.exists():
        return {"id":identifier,"content":template(identifier,""),"sha256":"missing","filepath":GLOBAL}
    if not p.is_file() or p.stat().st_nlink>1 or p.stat().st_size>MAX:raise ValueError("Arquivo de arquitetura inválido.")
    raw = p.read_bytes()
    return {"id":identifier,"content":raw.decode("utf-8-sig"),"sha256":digest(raw),"filepath":p.relative_to(Path(root).resolve()).as_posix()}

def write(root, identifier, content, expected_sha256):
    if not isinstance(content,str) or len(content.encode("utf-8"))>MAX or "\x00" in content or not re.match(r"^#\s+"+re.escape(identifier)+r"(?:\s|$)",content):
        raise ValueError("Conteúdo ou ID de arquitetura inválido.")
    with LOCK:
        p=path_for(root,identifier)
        current=read(root,identifier)
        if current["sha256"]!=expected_sha256:raise ValueError("Conflito de versão: reabra a arquitetura antes de salvar.")
        atomic(p,content)
        return read(root,identifier)

def atomic(path,content):
    path.parent.mkdir(parents=True,exist_ok=True)
    temporary=None
    try:
        with NamedTemporaryFile(dir=path.parent,delete=False) as file:
            temporary=Path(file.name)
            file.write(content.encode("utf-8"))
        os.replace(temporary,path)
    finally:
        if temporary and temporary.exists():temporary.unlink()

def create(root,title):
    if not isinstance(title,str) or not title.strip() or len(title)>100 or any(ord(c)<32 for c in title):raise ValueError("Nome de módulo inválido.")
    title=title.strip()
    slug=re.sub(r"[^a-z0-9]+","-",unicodedata.normalize("NFKD",title).encode("ascii","ignore").decode().lower()).strip("-")[:80].rstrip("-")
    if not slug:raise ValueError("Informe um nome de módulo válido.")
    with LOCK:
        rows=catalog(root)
        if any(row["filepath"].endswith("-"+slug+".md") and row["filepath"].split("/")[-1].split("-",2)[-1]==slug+".md" for row in rows):
            raise ValueError("Módulo já cadastrado. Atualize o documento existente.")
        identifier="ARC-"+str(max(int(row["id"].split("-")[1]) for row in rows)+1).zfill(4)
        p=safe_path(root,MODULES+"/"+identifier+"-"+slug+".md")
        if p.exists():raise ValueError("Módulo já cadastrado.")
        atomic(p,template(identifier,title))
        return read(root,identifier)
