"""Project-scoped rich documents. Harness source files remain authoritative and untouched."""
import hashlib
import io
import json
import threading
import base64
import re
import difflib
from pathlib import Path

from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE
from fastapi import Depends, HTTPException, Query
from fastapi.responses import StreamingResponse, FileResponse
from pydantic import BaseModel

from gitide_server import vcs

LOCK = threading.RLock()
MAX_BYTES = 4 * 1024 * 1024
NODES = {"doc", "paragraph", "text", "heading", "bulletList", "orderedList", "listItem",
         "taskList", "taskItem", "blockquote", "codeBlock", "hardBreak", "horizontalRule",
         "table", "tableRow", "tableHeader", "tableCell", "callout", "details", "detailsSummary", "detailsContent",
         "columns", "column", "pageBreak", "status", "date", "image", "attachment", "mathBlock", "mathInline", "video", "audio", "pdf", "tabs", "tab", "tabLabel", "tabPanel", "footnotes", "footnote", "footnoteReference"}
MARKS = {"bold", "italic", "strike", "underline", "code", "link", "highlight", "textStyle", "subscript", "superscript"}


class DocumentAsset(BaseModel):
    name: str
    data: str
    image: bool = False


def safe_asset_url(value):
    return isinstance(value, str) and (bool(re.match(r"^https?://[^\s]+$", value, re.I)) or
        bool(re.fullmatch(r"/api/projects/\d+/documents/assets/[a-f0-9]{64}\.[a-z0-9]+", value)))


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
        if node.get("type") in {"image", "attachment", "video", "audio", "pdf"}:
            url = attrs.get("url" if node["type"] == "attachment" else "src", "")
            if not safe_asset_url(url):
                raise HTTPException(422, "Endereço de arquivo inválido.")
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
    if node["type"] in {"status", "mathBlock", "mathInline"}:
        return str(node.get("attrs", {}).get("text", ""))
    if node["type"] == "date":
        return str(node.get("attrs", {}).get("date", ""))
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
    if "subscript" in marks: run.font.subscript = True
    if "superscript" in marks: run.font.superscript = True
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


def render_word(title, document, project=None):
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
            if kind in {"callout", "details", "detailsContent", "columns", "column", "tabs", "tab", "tabPanel", "footnotes", "footnote"}:
                blocks(parent, children, depth)
            elif kind == "pageBreak":
                parent.add_paragraph().add_run().add_break(__import__('docx.enum.text', fromlist=['WD_BREAK']).WD_BREAK.PAGE)
            elif kind in {"image", "attachment", "video", "audio", "pdf"}:
                attrs = node.get("attrs", {})
                para = parent.add_paragraph()
                label = attrs.get("alt") or attrs.get("name") or ("Imagem" if kind == "image" else "Anexo")
                url = attrs.get("src") or attrs.get("url") or ""
                embedded = False
                if kind == "image" and project and url.startswith(f'/api/projects/{project.id}/documents/assets/'):
                    key = url.rsplit('/', 1)[-1]
                    if re.fullmatch(r'[a-f0-9]{64}\.(png|jpg|jpeg|gif)', key):
                        path = safe_path(project, '.documents/assets/' + key)
                        if path.is_file():
                            try:
                                para.add_run().add_picture(str(path), width=Inches(5))
                                embedded = True
                            except Exception:
                                pass  # Keep the filename/reference when a format cannot be embedded.
                if not embedded: inline(para, {"type":"text", "text":label + " — " + url})
            elif kind in {"mathBlock", "status", "date"}:
                parent.add_paragraph(text_content(node))
            elif kind in ("bulletList", "orderedList", "taskList"):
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


class HarnessRichSave(BaseModel):
    key: str
    markdown: str
    document: dict


def harness_rich_key(key, markdown):
    return hashlib.sha256((key + "\0" + markdown).encode("utf-8")).hexdigest()


class SourceSync(RichSave):
    source_revision: str


def source_revision(parts):
    return hashlib.sha256(json.dumps(parts, sort_keys=True, ensure_ascii=False).encode('utf-8')).hexdigest()


def merge_source_document(base, current, incoming):
    """Merge disjoint top-level edits; overlapping edits require review."""
    if current == base or current == incoming: return incoming
    if incoming == base: return current
    if not base: return None
    old, manual, new = (x.get('content', []) for x in (base, current, incoming))
    token = lambda nodes: [json.dumps(n,sort_keys=True) for n in nodes]
    def changes(nodes):
        return [(i,j,nodes[a:b]) for op,i,j,a,b in difflib.SequenceMatcher(None,token(old),token(nodes),autojunk=False).get_opcodes() if op != 'equal']
    edits = changes(manual)
    for edit in changes(new):
        if edit in edits: continue
        i,j,_ = edit
        for a,b,_ in edits:
            if (i==j and a<=i<=b) or (a==b and i<=a<=j) or max(i,a)<min(j,b): return None
        edits.append(edit)
    content = list(old)
    for i,j,replacement in sorted(edits,key=lambda e:e[0],reverse=True): content[i:j] = replacement
    return {**current,'content':content}


def register(app, catalog, sources, get_project, get_db, get_key, source_parts=None):
    @app.get("/api/projects/{project_id}/documents/harness-rich/{digest}", tags=["Documentos"])
    def read_harness_rich(digest: str, project=Depends(get_project), _=Depends(get_key)):
        if not re.fullmatch(r"[a-f0-9]{64}", digest):
            raise HTTPException(422, "Identificador inválido.")
        target = safe_path(project, ".documents/harness-editor/" + digest + ".json")
        if not target.is_file(): return {"document": None}
        if target.stat().st_size > MAX_BYTES: raise HTTPException(413, "Documento extenso demais.")
        return {"document": json.loads(target.read_text(encoding="utf-8"))}

    @app.put("/api/projects/{project_id}/documents/harness-rich", tags=["Documentos"])
    def save_harness_rich(payload: HarnessRichSave, project=Depends(get_project), _=Depends(get_key)):
        if len(payload.key) > 2000 or len(payload.markdown.encode("utf-8")) > MAX_BYTES:
            raise HTTPException(413, "Documento extenso demais.")
        raw = validate(payload.document)
        digest = harness_rich_key(payload.key, payload.markdown)
        target = safe_path(project, ".documents/harness-editor/" + digest + ".json")
        with LOCK:
            target.parent.mkdir(parents=True, exist_ok=True)
            temp = target.with_suffix('.tmp')
            temp.write_text(raw, encoding="utf-8")
            temp.replace(target)
        return {"digest": digest}

    @app.post("/api/projects/{project_id}/documents/assets", tags=["Documentos"])
    def upload_asset(payload: DocumentAsset, project=Depends(get_project), _=Depends(get_key)):
        if len(payload.data) > 12 * 1024 * 1024:
            raise HTTPException(413, "Arquivo excede 8 MiB.")
        try:
            data = base64.b64decode(payload.data, validate=True)
        except (ValueError, TypeError):
            raise HTTPException(422, "Arquivo inválido.")
        if not data or len(data) > 8 * 1024 * 1024:
            raise HTTPException(413, "Arquivo vazio ou maior que 8 MiB.")
        name = Path(payload.name.replace('\\', '/')).name[:180]
        ext = Path(name).suffix.lower().lstrip('.')
        if ext not in {"png", "jpg", "jpeg", "gif", "webp", "pdf", "txt", "md", "csv", "json", "docx", "xlsx", "pptx", "zip", "mp4", "webm", "mp3", "wav", "ogg", "m4a"}:
            raise HTTPException(422, "Tipo de arquivo não suportado.")
        signatures = {"png":data.startswith(b'\x89PNG\r\n\x1a\n'), "jpg":data.startswith(b'\xff\xd8\xff'),
                      "jpeg":data.startswith(b'\xff\xd8\xff'), "gif":data[:6] in (b'GIF87a',b'GIF89a'),
                      "webp":data[:4] == b'RIFF' and data[8:12] == b'WEBP'}
        if payload.image and not signatures.get(ext, False):
            raise HTTPException(422, "Imagem inválida. Use PNG, JPEG, GIF ou WebP.")
        key = hashlib.sha256(data).hexdigest() + '.' + ext
        target = safe_path(project, '.documents/assets/' + key)
        with LOCK:
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists(): target.write_bytes(data)
        return {"url": f"/api/projects/{project.id}/documents/assets/{key}", "name": name, "size":len(data)}

    @app.get("/api/projects/{project_id}/documents/assets/{key}", tags=["Documentos"])
    def read_asset(key: str, project=Depends(get_project), _=Depends(get_key)):
        if not re.fullmatch(r"[a-f0-9]{64}\.[a-z0-9]+", key):
            raise HTTPException(404, "Arquivo não encontrado.")
        target = safe_path(project, '.documents/assets/' + key)
        if not target.is_file(): raise HTTPException(404, "Arquivo não encontrado.")
        types={'pdf':'application/pdf','mp4':'video/mp4','webm':'video/webm','mp3':'audio/mpeg','wav':'audio/wav','ogg':'audio/ogg','m4a':'audio/mp4','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg','gif':'image/gif','webp':'image/webp'}
        return FileResponse(target, media_type=types.get(target.suffix[1:], 'application/octet-stream'), filename=key, headers={'X-Content-Type-Options':'nosniff'})

    def config(kind):
        if kind not in catalog:
            raise HTTPException(404, "Documento inexistente.")
        return catalog[kind]

    def parts(project, kind):
        config(kind)
        return source_parts(project, kind) if source_parts else [{'markdown':sources(project,kind),'document':None}]

    def sync_meta(project, kind):
        path = safe_path(project, f'.documents/business-editor/{kind}.sync.json')
        return path, json.loads(path.read_text(encoding='utf-8')) if path.is_file() else {}

    @app.get("/api/projects/{project_id}/documents/editor/{kind}/sources", tags=["Documentos"])
    def read_sources(kind: str, project=Depends(get_project), _=Depends(get_key)):
        with LOCK:
            items=parts(project,kind)
            _, revision=saved(project,kind)
            return {'parts':items,'source_revision':source_revision(items),'revision':revision}

    @app.post("/api/projects/{project_id}/documents/editor/{kind}/sync", tags=["Documentos"])
    def sync_sources(kind: str, payload: SourceSync, project=Depends(get_project), db=Depends(get_db), _=Depends(get_key)):
        config(kind); validate(payload.document)
        with LOCK:
            if source_revision(parts(project,kind)) != payload.source_revision:
                raise HTTPException(409,'As fontes Harness mudaram. Tente atualizar novamente.')
            current, revision=saved(project,kind)
            if revision != payload.expected_revision:
                raise HTTPException(409,'O consolidado mudou em outra sessão. As edições foram preservadas.')
            path, meta=sync_meta(project,kind)
            merged=payload.document if current is None else merge_source_document(meta.get('baseline'),current,payload.document)
            conflict=merged is None
            if conflict:
                meta['pending']=payload.document
                meta['pending_revision']=payload.source_revision
            else:
                raw=validate(merged)
                if merged != current:
                    vcs.write_project_file(db,project,relative(kind),raw)
                    revision=hashlib.sha256(raw.encode('utf-8')).hexdigest()
                meta={'baseline':payload.document,'source_revision':payload.source_revision}
            path.parent.mkdir(parents=True,exist_ok=True)
            temporary=path.with_suffix('.tmp');temporary.write_text(json.dumps(meta,ensure_ascii=False),encoding='utf-8');temporary.replace(path)
            return {'document':current if conflict else merged,'revision':revision,'sync_status':'conflict' if conflict else 'synced'}

    @app.get("/api/projects/{project_id}/documents/editor/{kind}/pending", tags=["Documentos"])
    def pending_sources(kind: str, project=Depends(get_project), _=Depends(get_key)):
        config(kind)
        with LOCK:
            _, meta=sync_meta(project,kind)
            return {'document':meta.get('pending')}

    @app.get("/api/projects/{project_id}/documents/editor/{kind}", tags=["Documentos"])
    def read(kind: str, source: bool = Query(False), project=Depends(get_project), _=Depends(get_key)):
        meta = config(kind)
        with LOCK:
            document, revision = saved(project, kind)
        _, sync = sync_meta(project,kind)
        result = {"title": meta["title"], "revision": revision, "document": document, "sync_status":"conflict" if sync.get("pending") else "synced"}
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
        return StreamingResponse(render_word(meta["title"], document, project),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": 'attachment; filename="' + meta["filename"] + '"'})
