"""Project-scoped rich documents. Harness source files remain authoritative and untouched."""
import hashlib
import io
import json
import threading
from pathlib import Path

from docx import Document
from docx.shared import Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE
from fastapi import Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from gitide_server import vcs

LOCK = threading.RLock()
MAX_BYTES = 4 * 1024 * 1024
NODES = {"doc", "paragraph", "text", "heading", "bulletList", "orderedList", "listItem",
         "taskList", "taskItem", "blockquote", "codeBlock", "hardBreak", "horizontalRule",
         "table", "tableRow", "tableHeader", "tableCell"}
MARKS = {"bold", "italic", "strike", "underline", "code", "link", "highlight"}


class RichSave(BaseModel):
    expected_revision: str
    document: dict


def validate(document):
    count = 0
    def walk(node, depth=0):
        nonlocal count
        count += 1
        if count > 100000 or depth > 64 or not isinstance(node, dict) or node.get("type") not in NODES:
            raise HTTPException(422, "Estrutura de documento inválida ou extensa demais.")
        if node.get("type") == "text" and not isinstance(node.get("text"), str):
            raise HTTPException(422, "Texto inválido.")
        attrs = node.get("attrs", {})
        if not isinstance(attrs, dict):
            raise HTTPException(422, "Atributos inválidos.")
        marks = node.get("marks", [])
        if not isinstance(marks, list):
            raise HTTPException(422, "Formatação inválida.")
        for mark in marks:
            if not isinstance(mark, dict) or mark.get("type") not in MARKS or not isinstance(mark.get("attrs", {}), dict):
                raise HTTPException(422, "Formatação não suportada.")
        children = node.get("content", [])
        if not isinstance(children, list):
            raise HTTPException(422, "Conteúdo inválido.")
        for child in children:
            walk(child, depth + 1)
    if document.get("type") != "doc":
        raise HTTPException(422, "Documento inválido.")
    walk(document)
    raw = json.dumps(document, ensure_ascii=False, indent=2) + "\n"
    if len(raw.encode("utf-8")) > MAX_BYTES:
        raise HTTPException(413, "Documento excede 4 MiB.")
    return raw


def relative(kind):
    return f".documents/business-editor/{kind}.json"


def safe_path(project, rel):
    root = Path(project.path).resolve()
    target = (root / rel).resolve()
    if not target.is_relative_to(root):
        raise HTTPException(400, "Caminho fora do projeto.")
    return target


def saved(project, kind):
    path = safe_path(project, relative(kind))
    if not path.exists():
        return None, "missing"
    if path.stat().st_size > MAX_BYTES:
        raise HTTPException(413, "Documento armazenado excede o limite.")
    raw = path.read_text(encoding="utf-8")
    try:
        document = json.loads(raw)
        validate(document)
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(422, "Documento armazenado inválido. O arquivo original foi preservado.")
    return document, hashlib.sha256(raw.encode("utf-8")).hexdigest()


def text_content(node):
    if node["type"] == "text":
        return node.get("text", "")
    if node["type"] == "hardBreak":
        return "\n"
    return "".join(text_content(c) for c in node.get("content", []))


def inline(paragraph, node):
    if node["type"] == "hardBreak":
        paragraph.add_run().add_break()
        return
    marks = {m["type"]: m.get("attrs", {}) for m in node.get("marks", [])}
    text = text_content(node)
    url = marks.get("link", {}).get("href", "")
    run = paragraph.add_run(text)
    if "bold" in marks: run.bold = True
    if "italic" in marks: run.italic = True
    if "underline" in marks or "link" in marks: run.underline = True
    if "strike" in marks: run.font.strike = True
    if "code" in marks:
        run.font.name = "Consolas"
    if "highlight" in marks:
        from docx.enum.text import WD_COLOR_INDEX
        run.font.highlight_color = WD_COLOR_INDEX.YELLOW
    if isinstance(url, str) and url.lower().startswith(("https://", "http://", "mailto:")):
        link = OxmlElement("w:hyperlink")
        link.set(qn("r:id"), paragraph.part.relate_to(url, RELATIONSHIP_TYPE.HYPERLINK, is_external=True))
        run.font.color.rgb = RGBColor.from_string("2563EB")
        link.append(run._r)
        paragraph._p.append(link)


def render_word(title, document):
    output = Document()
    normal = output.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    output.core_properties.title = title
    if not document.get("content") or document["content"][0]["type"] != "heading":
        output.add_heading(title, 0)

    def blocks(parent, nodes, depth=0):
        for node in nodes:
            kind = node["type"]
            children = node.get("content", [])
            if kind in ("bulletList", "orderedList", "taskList"):
                for i, item in enumerate(children):
                    for j, child in enumerate(item.get("content", [])):
                        if child["type"] != "paragraph":
                            blocks(parent, [child], depth + 1)
                            continue
                        para = parent.add_paragraph()
                        para.paragraph_format.left_indent = Pt(18 * (depth + 1))
                        if j == 0:
                            prefix = ("☑ " if item.get("attrs", {}).get("checked") else "☐ ") if kind == "taskList" else (f"{i + int(node.get('attrs', {}).get('start') or 1)}. " if kind == "orderedList" else "• ")
                            para.add_run(prefix)
                        for part in child.get("content", []):
                            inline(para, part)
            elif kind == "table":
                if not children:
                    continue
                cols = max(len(r.get("content", [])) for r in children)
                if not cols:
                    continue
                table = parent.add_table(rows=len(children), cols=cols)
                table.style = "Table Grid"
                for ri, row in enumerate(children):
                    for ci, cell in enumerate(row.get("content", [])):
                        dest = table.cell(ri, ci)
                        # Tiptap supports cell spans; exported cells retain text in row order.
                        blocks(dest, cell.get("content", []), depth)
                        if len(dest.paragraphs) > 1 and not dest.paragraphs[0].text:
                            dest._tc.remove(dest.paragraphs[0]._p)
                        if cell["type"] == "tableHeader":
                            for para in dest.paragraphs:
                                for run in para.runs:
                                    run.bold = True
            elif kind == "blockquote":
                for child in children:
                    para = parent.add_paragraph(style="Quote")
                    for part in child.get("content", []):
                        inline(para, part)
            elif kind == "horizontalRule":
                para = parent.add_paragraph()
                ppr = para._p.get_or_add_pPr()
                border = OxmlElement("w:pBdr")
                bottom = OxmlElement("w:bottom")
                for key, value in {"val":"single","sz":"4","color":"A0A0A0"}.items():
                    bottom.set(qn("w:" + key), value)
                border.append(bottom)
                ppr.append(border)
            elif kind == "codeBlock":
                para = parent.add_paragraph()
                run = para.add_run(text_content(node))
                run.font.name = "Consolas"
                run.font.size = Pt(9)
            else:
                level = node.get("attrs", {}).get("level", 1)
                style = f"Heading {level}" if kind == "heading" and level in range(1, 7) else None
                para = parent.add_paragraph(style=style)
                for part in children:
                    inline(para, part)

    blocks(output, document.get("content", []))
    stream = io.BytesIO()
    output.save(stream)
    stream.seek(0)
    return stream


def register(app, catalog, sources, get_project, get_db, get_key):
    def config(kind):
        if kind not in catalog:
            raise HTTPException(404, "Documento inexistente.")
        return catalog[kind]

    @app.get("/api/projects/{project_id}/documents/editor/{kind}", tags=["Documentos"])
    def read(kind: str, source: bool = Query(False), project=Depends(get_project), _=Depends(get_key)):
        meta = config(kind)
        with LOCK:
            document, revision = saved(project, kind)
        result = {"title": meta["title"], "revision": revision, "document": document}
        if source or document is None:
            result["markdown"] = sources(project, kind)
        return result

    @app.put("/api/projects/{project_id}/documents/editor/{kind}", tags=["Documentos"])
    def save(kind: str, payload: RichSave, project=Depends(get_project), db=Depends(get_db), _=Depends(get_key)):
        config(kind)
        raw = validate(payload.document)
        with LOCK:
            _, current = saved(project, kind)
            if current != payload.expected_revision:
                raise HTTPException(409, "O documento foi alterado em outra sessão. Recarregue antes de salvar.")
            safe_path(project, relative(kind))
            vcs.write_project_file(db, project, relative(kind), raw)
        return {"revision": hashlib.sha256(raw.encode("utf-8")).hexdigest()}

    @app.get("/api/projects/{project_id}/documents/editor/{kind}/word", tags=["Documentos"])
    def export(kind: str, project=Depends(get_project), _=Depends(get_key)):
        meta = config(kind)
        with LOCK:
            document, _revision = saved(project, kind)
        if document is None:
            raise HTTPException(409, "Salve o documento antes de exportar.")
        return StreamingResponse(render_word(meta["title"], document),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": 'attachment; filename="' + meta["filename"] + '"'})
