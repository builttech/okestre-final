import json
import pytest
from gitide_server import agent_skills as skills
from gitide_server import skill_references as refs


def save(root, *rows):
    return skills.save(root, skills.SkillUpdate(revision=skills.load(root)["revision"], skills=list(rows)))


def test_live_sources_and_optional_omission(tmp_path):
    docs=tmp_path/".documents"
    docs.mkdir()
    path=docs/"design.md"
    path.write_text("# Design\nVersão 1", encoding="utf-8")
    row=skills.Skill(name="design",content="Revise os presets.",references=[
        refs.SkillReference(title="Design",kind="document",path=".documents/design.md"),
        refs.SkillReference(title="Padrão",content="REFERENCIA_INLINE"),
        refs.SkillReference(title="Opcional",kind="document",path=".documents/absent.txt",required=False)
    ])
    stored=save(tmp_path,row)
    assert refs.catalog(tmp_path)[0]["path"]==".documents/design.md"
    assert skills.prepare_context(tmp_path,"olá")==("",[])
    context, trace=skills.prepare_context(tmp_path,"/design")
    assert "REFERÊNCIAS DAS SKILLS" in context and "Versão 1" in context and "REFERENCIA_INLINE" in context
    assert [r["status"] for r in trace[0]["references"]]==["loaded","loaded","omitted"]
    sha=trace[0]["references"][0]["sha256"]
    path.write_text("# Design\nVersão 2", encoding="utf-8")
    context,trace=skills.prepare_context(tmp_path,"/design")
    assert "Versão 2" in context and "Versão 1" not in context
    assert sha!=trace[0]["references"][0]["sha256"]
    assert skills.load(tmp_path)==stored
    path.unlink()
    with pytest.raises(refs.ReferenceError, match="/design — Design"):
        skills.prepare_context(tmp_path,"/design")


@pytest.mark.parametrize("path",["../outside.md","C:/outside.md",".documents/../secret.md",".documents/a\\b.md",".documents/a:stream.md",".documents/.secret.md",".documents/secrets.json",".documents/file.exe",".documents/folder//a.md",".documents/a./b.md"])
def test_invalid_reference_paths(path):
    with pytest.raises(ValueError):
        refs.SkillReference(title="Ref",kind="document",path=path)


def test_rich_document_and_limits(tmp_path):
    folder=tmp_path/".documents"/"business-editor"
    folder.mkdir(parents=True)
    rich=folder/"design.json"
    rich.write_text(json.dumps({"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Arquitetura"}]},{"type":"paragraph","content":[{"type":"text","text":"Preservar componentes"}]}]}), encoding="utf-8")
    assert refs.read_document(tmp_path,".documents/business-editor/design.json")["content"]=="## Arquitetura\nPreservar componentes"
    path=folder.parent/"long.txt"
    path.write_text("a"*12001,encoding="utf-8")
    with pytest.raises(refs.ReferenceError,match="12.000"):
        refs.read_document(tmp_path,".documents/long.txt")
    path.write_bytes(b"x"*(refs.MAX_BYTES+1))
    with pytest.raises(refs.ReferenceError,match="256"):
        refs.read_document(tmp_path,".documents/long.txt")
    row=skills.Skill(name="test",content="Base",references=[
        refs.SkillReference(title="A",content="a"*12000),
        refs.SkillReference(title="B",content="b"*12000),
        refs.SkillReference(title="C",content="c"*12000,required=False)
    ])
    save(tmp_path,row)
    _,trace=skills.prepare_context(tmp_path,"/test")
    assert trace[0]["references"][2]["status"]=="omitted"
    row.references[2].required=True
    save(tmp_path,row)
    with pytest.raises(refs.ReferenceError,match="32.000"):
        skills.prepare_context(tmp_path,"/test")


def test_global_project_relative_reference_isolation(tmp_path):
    profile=tmp_path/"profile";profile.mkdir()
    a=tmp_path/"a";b=tmp_path/"b"
    for root,content in [(a,"SOMENTE_A"),(b,"SOMENTE_B")]:
        (root/".documents").mkdir(parents=True)
        (root/".documents"/"guide.md").write_text(content,encoding="utf-8")
    row=skills.Skill(name="guide",content="Base",references=[refs.SkillReference(title="Guide",kind="document",path=".documents/guide.md")])
    filename=skills.global_filename(1)
    skills.save(profile,skills.SkillUpdate(revision=skills.load(profile,filename=filename)["revision"],skills=[row]),filename=filename)
    assert "SOMENTE_A" in skills.selected_context(a,"/guide",profile,1)
    context=skills.selected_context(b,"/guide",profile,1)
    assert "SOMENTE_B" in context and "SOMENTE_A" not in context
    assert not skills.selected_context(b,"/guide",profile,2)
    save(b,skills.Skill(name="guide",content="Local",enabled=False))
    assert not skills.selected_context(b,"/guide",profile,1)


def test_link_escape_rejected(tmp_path):
    docs=tmp_path/".documents";docs.mkdir()
    outside=tmp_path/"private.md";outside.write_text("private",encoding="utf-8")
    link=docs/"link.md"
    try:
        link.symlink_to(outside)
    except OSError:
        pytest.skip("Sistema não permite criar symlink")
    assert not refs.catalog(tmp_path)
    with pytest.raises(refs.ReferenceError):
        refs.read_document(tmp_path,".documents/link.md")
