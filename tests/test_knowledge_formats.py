"""Actual Office files and small deterministic PDF fixtures; never use real user data."""
from io import BytesIO
import json
import zipfile

import pytest

from gitide_server.ai.knowledge import KnowledgeError, MAX_BYTES
from gitide_server.ai.knowledge_context import build_context
from gitide_server.ai.knowledge_formats import extract, FormatError, MAX_EXPANDED
from test_knowledge import corpus


def pdf_bytes(text="Arquitetura verificavel", pages=1):
    # Minimal text-only PDF with a correct xref and one shared content stream.
    stream = ("BT /F1 12 Tf 40 700 Td (" + text + ") Tj ET").encode("ascii")
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>",
               ("<< /Type /Pages /Count "+str(pages)+" /Kids ["+" ".join(f"{i+5} 0 R" for i in range(pages))+"] >>").encode(),
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
               b"<< /Length "+str(len(stream)).encode()+b" >>\nstream\n"+stream+b"\nendstream"]
    objects += [b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>"]*pages
    result=bytearray(b"%PDF-1.4\n")
    offsets=[]
    for i,obj in enumerate(objects,1):
        offsets.append(len(result))
        result.extend(f"{i} 0 obj\n".encode()+obj+b"\nendobj\n")
    xref=len(result)
    result.extend(f"xref\n0 {len(objects)+1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        result.extend(f"{offset:010d} 00000 n \n".encode())
    result.extend(f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return bytes(result)


@pytest.mark.parametrize("fmt",["pdf","docx","xlsx","pptx"])
def test_document_ingestion_search_and_citations(corpus,fmt):
    store,engine,root,_=corpus
    name="reference."+fmt
    path=root/name
    marker="Arquitetura verificavel"
    if fmt=="pdf":
        path.write_bytes(pdf_bytes(marker))
    elif fmt=="docx":
        from docx import Document
        doc=Document()
        doc.add_paragraph(marker)
        doc.add_table(rows=1,cols=1).cell(0,0).text="Tabela conferida"
        doc.save(path)
    elif fmt=="xlsx":
        from openpyxl import Workbook
        book=Workbook()
        sheet=book.active
        sheet.title="Dados"
        sheet["A1"]=marker
        sheet["A2"]="=SUM(1,2)"
        book.create_sheet("Oculta").sheet_state="hidden"
        book["Oculta"]["A1"]="HIDDEN_MARKER"
        book.save(path)
        book.close()
    else:
        from pptx import Presentation
        deck=Presentation()
        slide=deck.slides.add_slide(deck.slide_layouts[5])
        slide.shapes.title.text=marker
        deck.save(path)
    source=store.register(1,name,7)
    assert source["format"]==fmt
    indexed=store.index(1,source["source_id"],1,7)
    assert indexed["chunk_count"]>=1
    hits=store.search(1,"arquitetura verificavel")
    assert marker in hits[0]["body"]
    assert hits[0]["format"]==fmt
    preview=build_context(engine,1,"arquitetura")
    assert preview["references"][0]["location_kind"]=="extracted_lines"
    assert preview["references"][0]["format"]==fmt
    assert marker in json.loads(preview["context"])[0]["text"]
    if fmt=="xlsx":
        assert "SUM(" not in hits[0]["body"]
        assert "HIDDEN_MARKER" not in hits[0]["body"]
    path.write_bytes(b"invalid")
    assert store.search(1,"arquitetura")==[]
    with pytest.raises(KnowledgeError):
        store.index(1,source["source_id"],indexed["revision"],7)


def archive_bytes(files):
    buffer=BytesIO()
    with zipfile.ZipFile(buffer,"w",zipfile.ZIP_DEFLATED) as archive:
        for name,value in files.items():
            archive.writestr(name,value)
    return buffer.getvalue()


@pytest.mark.parametrize("files",[
    {"../outside.xml":"bad"},
    {"word/vbaProject.bin":"bad"},
    {"word/embeddings/object.bin":"bad"},
    {"word/document.xml":"x"*(MAX_EXPANDED+1)},
    {"word/document.xml":'<!DOCTYPE x [<!ENTITY a "secret">]><x>&a;</x>'},
    {"word/document.xml":"invalid"},
])
def test_office_denies_unsafe_packages(files):
    data=archive_bytes({"[Content_Types].xml":"<Types/>",**files})
    with pytest.raises(FormatError):
        extract(data,"docx",MAX_BYTES)


def test_pdf_limits_and_no_ocr():
    with pytest.raises(FormatError,match="40 páginas"):
        extract(pdf_bytes(pages=41),"pdf",MAX_BYTES)
    with pytest.raises(FormatError,match="sem texto"):
        extract(pdf_bytes(""),"pdf",MAX_BYTES)
    with pytest.raises(FormatError):
        extract(b"%PDF-invalid","pdf",MAX_BYTES)


def test_extracted_secrets_never_indexed(corpus):
    store,engine,root,_=corpus
    (root/"private.pdf").write_bytes(pdf_bytes("KNOWN_PRIVATE_VALUE"))
    row=store.register(1,"private.pdf",7)
    with pytest.raises(KnowledgeError,match="protegido"):
        store.index(1,row["source_id"],1,7,secrets=("KNOWN_PRIVATE_VALUE",))
    assert store.search(1,"KNOWN")==[]
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT COUNT(*) FROM ai_knowledge_chunks").scalar()==0


def test_retrieval_candidate_work_is_bounded(corpus,monkeypatch):
    from gitide_server.ai import knowledge
    from time import perf_counter
    store,engine,root,_=corpus
    for i in range(60):
        name=f"fixture-{i}.md"
        (root/name).write_text("Arquitetura de teste "+("registro "*500),encoding="utf-8")
        source=store.register(1,name,7)
        store.index(1,source["source_id"],1,7)
    original=knowledge._read
    count=0
    def counted(*args,**kwargs):
        nonlocal count
        count+=1
        return original(*args,**kwargs)
    monkeypatch.setattr(knowledge,"_read",counted)
    start=perf_counter()
    hits=store.search(1,"arquitetura",limit=10)
    elapsed=perf_counter()-start
    assert len(hits)==10 and count<=40
    print(f"RAG synthetic retrieval: 60 sources; {count} reads; {elapsed:.3f}s")
