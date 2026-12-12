"""Harness v2: canonical documents, identity binding, and real browser editing."""
from types import SimpleNamespace
import pytest
from gitide_server import harness_architecture as arc, native_harness
from gitide_server.project_binding import ProjectBinding, attach
from test_native_harness import filled
from test_desktop import desktop

def test_architecture_identity_and_revision(tmp_path):
    first=tmp_path/"one";first.mkdir()
    second=tmp_path/"two";second.mkdir()
    a=SimpleNamespace(id=20,name="okestre-final",path=str(first))
    b=SimpleNamespace(id=46,name="act-ide-teste",path=str(second))
    binding=ProjectBinding.capture(a)
    with pytest.raises(ValueError):binding.verify(b)
    with pytest.raises(ValueError):attach({"project_id":46},binding)
    assert attach({},binding)["project_id"]==20
    a.path=str(second)
    with pytest.raises(ValueError):binding.verify(a)
    global_doc=arc.read(first,"ARC-0000")
    assert global_doc["sha256"]=="missing"
    text=filled("architecture.md","# ARC-0000 — Teste")
    saved=arc.write(first,"ARC-0000",text,"missing")
    with pytest.raises(ValueError):arc.write(first,"ARC-0000",text,"missing")
    module=arc.create(first,"Autenticação")
    assert module["id"]=="ARC-0001"
    with pytest.raises(ValueError):arc.create(first,"Autenticacao")
    assert arc.catalog(second)==[{"id":"ARC-0000","title":"Arquitetura do projeto","filepath":arc.GLOBAL}]
    assert arc.read(first,"ARC-0000")["sha256"]==saved["sha256"]
    assert not (second/".documents").exists()

def test_native_architecture_validation(tmp_path):
    global_doc=filled("architecture.md","# ARC-0000 — Test")
    native_harness.validate_write(tmp_path,{"filepath":arc.GLOBAL,"content":global_doc},1,"write_file")
    name=arc.MODULES+"/ARC-0001-auth.md"
    content=filled("architecture-module.md","# ARC-0001 — Auth")
    native_harness.validate_write(tmp_path,{"filepath":name,"content":content},1,"write_file")
    for relative in (".documents/design/design.md",".documents/dri/dri.md"):
        with pytest.raises(ValueError):native_harness.validate_write(tmp_path,{"filepath":relative,"content":"# Test"},1,"write_file")
    with pytest.raises(ValueError):native_harness.validate_write(tmp_path,{"filepath":name,"content":content.replace("ARC-0001","ARC-0002")},1,"write_file")
    target=tmp_path/name;target.parent.mkdir(parents=True);target.write_text(content,encoding="utf-8")
    with pytest.raises(ValueError,match="duplicado"):native_harness.validate_write(tmp_path,{"filepath":arc.MODULES+"/ARC-0001-duplicate.md","content":content},1,"write_file")

def test_architecture_browser_and_project_isolation(desktop):
    from playwright.sync_api import sync_playwright,expect
    other=desktop["project"].parent/"harness-isolation-other";other.mkdir()
    for root,label in ((desktop["project"],"TAP projeto A"),(other,"TAP projeto B")):
        directory=root/".documents";directory.mkdir(exist_ok=True)
        (directory/"project-charter.md").write_text("# "+label,encoding="utf-8")
        discovery=root/".discovery/saida";discovery.mkdir(parents=True,exist_ok=True)
        (discovery/"source.md").write_text(label,encoding="utf-8")
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True)
        page=browser.new_page(viewport={"width":1600,"height":1000})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && window.okestreHarnessDocuments && window.okestreArchitecture")
            first=page.evaluate("state.projects[0].id")
            headers=page.evaluate("getHeaders()")
            origin=desktop["origin"]
            created=page.request.post(origin+"/api/projects",headers=headers,data={"name":"Harness outro teste","path":str(other)})
            assert created.ok,created.text()
            second=created.json()["project"]["id"]
            def get(pid,path):
                r=page.request.get(origin+f"/api/projects/{pid}/"+path,headers=headers);assert r.ok,r.text();return r.json()
            a,b=get(first,"sdd/charter"),get(second,"sdd/charter")
            assert a["project_id"]==first and b["project_id"]==second
            assert "TAP projeto A" in a["content"] and "TAP projeto B" in b["content"]
            assert a["project_identity"]!=b["project_identity"]
            assert get(first,"discovery/files")[0]["project_id"]==first
            assert get(second,"discovery/files")[0]["project_id"]==second
            denied=page.request.post(origin+f"/api/projects/{second}/sdd/architecture",headers=headers,data={"title":"Wrong","project_identity":a["project_identity"]})
            assert denied.status==409
            page.evaluate("async id=>{await loadProjects();selectProject(id);switchTab('tab-sdd')}",first)
            page.locator('[data-harness-panel="harness-architecture-panel"]').click()
            expect(page.locator("#harness-arc-select")).to_have_value("ARC-0000",timeout=20000)
            doc=page.locator('[data-document="sdd-architecture-editor"]')
            expect(doc.locator("h1")).to_contain_text("ARC-0000")
            page.evaluate("window.okestreHarnessDocuments.getEditor('sdd-architecture-editor').chain().focus('end').insertContent('Evidência global A').run()")
            page.locator("#harness-arc-save").click()
            expect(page.locator("#harness-arc-status")).to_contain_text("Arquitetura salva",timeout=20000)
            page.once("dialog",lambda d:d.accept("Autenticação"))
            page.locator("#harness-arc-create").click()
            expect(page.locator("#harness-arc-select")).to_have_value("ARC-0001",timeout=20000)
            expect(doc.locator("h1")).to_contain_text("Autenticação")
            page.evaluate("window.okestreHarnessDocuments.getEditor('sdd-architecture-editor').chain().focus('end').insertContent('Evidência modular A').run()")
            page.locator("#harness-arc-save").click()
            expect(page.locator("#harness-arc-status")).to_contain_text("Arquitetura salva",timeout=20000)
            assert "Evidência modular A" in get(first,"sdd/architecture/ARC-0001")["content"]
            assert len(get(second,"sdd/architecture")["items"])==1
            page.evaluate("id=>selectProject(id)",second)
            page.locator('[data-harness-panel="harness-architecture-panel"]').click()
            expect(page.locator("#harness-arc-select")).to_have_value("ARC-0000",timeout=20000)
            expect(doc).not_to_contain_text("Evidência modular A")
            assert not (other/".documents/architecture/modules/ARC-0001-autenticacao.md").exists()
        finally:browser.close()


def test_package_progress_and_completion_form_browser(desktop):
    """Real frontend against controlled HTTP responses; backend lifecycle tested separately."""
    from playwright.sync_api import sync_playwright, expect
    root = desktop["project"]
    code = "TASK-RF-0001-01-001"
    rid, pid = "a"*32, "b"*32
    folder = root / ".documents/task"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "task.md").write_text("- [ ] " + code + ": Teste de aceite\n", encoding="utf-8")
    details = native_harness._template("task.details.md")[0].replace(
        "Módulos, arquivos, APIs e dados", "Arquivo autorizado: src.py").replace(
        "Testes obrigatórios", "Teste obrigatório: python -m pytest").replace(
        "Critérios verificáveis", "Resultado de teste confirmado")
    (folder / "task.details.md").write_text(details, encoding="utf-8")
    submissions = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width":1600,"height":1000})
        try:
            page.route("**/harness/packages", lambda route: route.fulfill(json={
                "items":[{"id":pid,"status":"awaiting_acceptance","completed":0,"total":1,
                          "tasks":[{"task":code,"status":"awaiting_review","attempts":1,"run_id":rid}]}],
                "unavailable":0}))
            page.route("**/harness/tasks/*/runs", lambda route: route.fulfill(json={"items":[{
                "id":rid,"status":"completed" if submissions else "awaiting_review",
                "plan_revision":"c"*64,"files":{},"commands":[],"architectures":{},"issues":[]}]}))
            def completion(route):
                if route.request.method == "GET":
                    route.fulfill(json={"run_id":rid,"task":code,"revision":"d"*64,
                        "criteria":{"Aceite":"Resultado confirmado","Definition of Done":"Testes aprovados"},
                        "architectures":{arc.GLOBAL:{"sha256":"e"*64,"reconciled":False}}})
                else:
                    submissions.append(route.request.post_data_json)
                    route.fulfill(json={"status":"completed"})
            page.route("**/harness/runs/*/completion", completion)
            page.goto(desktop["url"])
            page.wait_for_function("typeof state!=='undefined' && state.projects.length>0 && typeof sddRenderHarnessPackages==='function'")
            first=page.evaluate("state.projects[0].id")
            page.evaluate("id=>{selectProject(id);switchTab('tab-sdd')}",first)
            page.locator('[data-harness-panel="harness-tasks-panel"]').click()
            panel=page.locator('section[aria-label="Pacotes Harness"]')
            expect(panel).to_contain_text("Aguardando aceite",timeout=20000)
            expect(panel).to_contain_text("0/1 tarefas com aceite")
            panel.locator("summary").click()
            expect(panel).to_contain_text("/harness-continuar "+pid)
            expect(page.locator("#sdd-project-tasks-container .sdd-task-toggle")).to_be_disabled()
            page.locator("#sdd-project-tasks-container .sdd-task-detail-action").first.click()
            form=page.locator("#sdd-harness-run-evidence")
            expect(form).to_contain_text("Revisão humana de aceite",timeout=20000)
            button=form.get_by_role("button",name="Aprovar aceite e concluir")
            button.click()
            expect(form).to_contain_text("Confirme todos os critérios")
            assert not submissions
            for check in form.get_by_role("checkbox").all():
                check.check()
            form.locator("select").select_option("no_impact")
            form.locator("textarea").fill("Aceite e ausência de impacto revisados.")
            # The confirmation widget is separate from the controller's form.
            page.evaluate("window.gitideConfirm = async () => true")
            button.click()
            expect(form).to_contain_text("Aceite registrado",timeout=20000)
            assert submissions == [{"revision":"d"*64,
                "accepted":{"Aceite":True,"Definition of Done":True},
                "impacts":{arc.GLOBAL:"no_impact"},"note":"Aceite e ausência de impacto revisados."}]
        finally:
            browser.close()
