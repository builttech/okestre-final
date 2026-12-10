"""Bounded extraction of local binary document formats.

No OCR, network fetch, formula evaluation, macros or embedded object execution.
PDFium is serialized because the native library is not thread-safe. Limits
reduce resource use but do not constitute an operating-system parser sandbox.
"""
from io import BytesIO
from pathlib import PurePosixPath
from threading import Lock
import posixpath
import re
import zipfile

FORMATS = {".pdf": "pdf", ".docx": "docx", ".xlsx": "xlsx", ".pptx": "pptx"}
MAX_EXPANDED = 4 * 1024 * 1024
MAX_ENTRIES = 256
MAX_PARTS = 40
PDF_LOCK = Lock()


class FormatError(ValueError):
    pass


class Output:
    def __init__(self, limit):
        self.limit = limit
        self.size = 0
        self.parts = []

    def add(self, text):
        if not text or not text.strip():
            return
        text = text.replace("\r\n", "\n").replace("\r", "\n")
        if any(ord(c) < 32 and c not in "\n\t" for c in text):
            raise FormatError("Texto extraído contém caracteres inválidos.")
        self.size += len(text.encode("utf-8")) + 1
        if self.size > self.limit:
            raise FormatError("Texto extraído excede o limite de 512 KiB.")
        self.parts.append(text)

    def finish(self):
        if not self.parts:
            raise FormatError("Documento sem texto extraível. OCR não está habilitado.")
        return "\n".join(self.parts)


def _pdf(data, output):
    import pypdfium2 as pdfium
    if not data.startswith(b"%PDF-"):
        raise FormatError("Arquivo PDF inválido.")
    with PDF_LOCK:
        doc = pdfium.PdfDocument(data)
        try:
            if not 1 <= len(doc) <= MAX_PARTS:
                raise FormatError("PDF excede o limite de 40 páginas.")
            for number in range(len(doc)):
                page = doc[number]
                try:
                    textpage = page.get_textpage()
                    try:
                        if textpage.count_chars() > output.limit:
                            raise FormatError("Página PDF excede o limite de texto.")
                        text = textpage.get_text_range()
                    finally:
                        textpage.close()
                finally:
                    page.close()
                if text.strip():
                    output.add(f"[Página {number + 1}]\n{text}")
        finally:
            doc.close()


NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}
def q(prefix, name):
    return "{"+NS[prefix]+"}"+name


def _archive(data):
    archive = zipfile.ZipFile(BytesIO(data))
    try:
        entries = archive.infolist()
        if len(entries) > MAX_ENTRIES or sum(e.file_size for e in entries) > MAX_EXPANDED:
            raise FormatError("Pacote Office excede os limites de expansão.")
        names = set()
        for entry in entries:
            name = entry.filename
            parts = PurePosixPath(name).parts
            if (name.casefold() in names or not parts or name.startswith("/") or
                    "\\" in name or ":" in name or ".." in parts or entry.flag_bits & 1 or
                    (entry.external_attr >> 16) & 0o170000 == 0o120000):
                raise FormatError("Pacote Office protegido ou inválido.")
            names.add(name.casefold())
            if any(word in name.casefold() for word in ("vbaproject", "/embeddings/", "/activex/")):
                raise FormatError("Objetos incorporados e macros não são permitidos.")
        if "[Content_Types].xml" not in archive.namelist():
            raise FormatError("Pacote Office inválido.")
        return archive
    except Exception:
        archive.close()
        raise


def _xml(archive, name):
    from defusedxml.ElementTree import fromstring
    # Never extract ZIP entries to the filesystem.
    with archive.open(name) as stream:
        raw = stream.read(MAX_EXPANDED + 1)
    if len(raw) > MAX_EXPANDED:
        raise FormatError("Parte XML excede o limite.")
    return fromstring(raw, forbid_dtd=True, forbid_entities=True, forbid_external=True)


def _texts(element, prefix):
    return "".join(t.text or "" for t in element.iter(q(prefix,"t")))


def _parts(archive, part, root, tag):
    """Respect document ordering; resolve internal package paths only."""
    directory, filename = posixpath.split(part)
    rels = _xml(archive, posixpath.join(directory, "_rels", filename+".rels"))
    targets = {}
    for item in rels.findall(q("rel","Relationship")):
        rid = item.get("Id")
        if not rid or rid in targets:
            raise FormatError("Relacionamentos Office inválidos.")
        target = item.get("Target", "")
        if item.get("TargetMode") == "External" or not target or ":" in target or "\\" in target:
            targets[rid] = None
        else:
            resolved = posixpath.normpath(target.lstrip("/") if target.startswith("/") else posixpath.join(directory,target))
            targets[rid] = resolved if resolved.startswith(directory+"/") and not resolved.startswith("../") else None
    rows = list(root.iter(tag))
    if not 1 <= len(rows) <= MAX_PARTS:
        raise FormatError("Documento excede o limite de 40 partes.")
    for row in rows:
        name = targets.get(row.get(q("r","id")))
        if not name or name not in archive.namelist():
            raise FormatError("Parte Office externa ou indisponível.")
        yield row, name


def _docx(archive, output):
    root = _xml(archive,"word/document.xml")
    body = root.find(q("w","body"))
    if body is None:
        raise FormatError("Documento Word inválido.")
    for paragraph in body.iter(q("w","p")):
        output.add(_texts(paragraph,"w"))


def _xlsx(archive, output):
    root = _xml(archive,"xl/workbook.xml")
    shared = []
    if "xl/sharedStrings.xml" in archive.namelist():
        shared = [_texts(si,"s") for si in _xml(archive,"xl/sharedStrings.xml").iter(q("s","si"))]
    cells = 0
    for sheet, name in _parts(archive,"xl/workbook.xml",root,q("s","sheet")):
        if sheet.get("state","visible") != "visible":
            continue
        if not name.startswith("xl/worksheets/") or not name.endswith(".xml"):
            raise FormatError("Planilha não suportada.")
        rows = _xml(archive,name)
        output.add("[Planilha "+sheet.get("name","")+" · valores armazenados]")
        for cell in rows.iter(q("s","c")):
            cells += 1
            if cells > 10000:
                raise FormatError("Planilha excede o limite de 10.000 células.")
            coordinate = cell.get("r","")
            if not re.fullmatch(r"[A-Z]{1,3}[1-9][0-9]{0,6}",coordinate):
                raise FormatError("Referência de célula inválida.")
            kind = cell.get("t","n")
            value = cell.findtext(q("s","v"),default="")
            if kind == "s":
                index = int(value)
                if index < 0 or index >= len(shared):
                    raise FormatError("Referência de texto inválida.")
                value = shared[index]
            elif kind == "inlineStr":
                value = _texts(cell,"s")
            elif kind == "b":
                value = {"0":"FALSE","1":"TRUE"}.get(value,value)
            if value:
                output.add(coordinate+": "+value+(" [resultado armazenado]" if cell.find(q("s","f")) is not None else ""))


def _pptx(archive, output):
    root = _xml(archive,"ppt/presentation.xml")
    for number, (_, name) in enumerate(_parts(archive,"ppt/presentation.xml",root,q("p","sldId")),1):
        if not name.startswith("ppt/slides/") or not name.endswith(".xml"):
            raise FormatError("Slide inválido.")
        slide = _xml(archive,name)
        if slide.get("show") == "0":
            continue
        text = "\n".join(_texts(p,"a") for p in slide.iter(q("a","p")))
        if text.strip():
            output.add(f"[Slide {number}]\n{text}")


def extract(data, format_name, limit):
    output = Output(limit)
    try:
        if format_name == "pdf":
            _pdf(data,output)
        else:
            with _archive(data) as archive:
                {"docx":_docx,"xlsx":_xlsx,"pptx":_pptx}[format_name](archive,output)
        return output.finish()
    except FormatError:
        raise
    except Exception:
        raise FormatError("Documento inválido, criptografado ou não suportado.") from None
