"""Skills cards and shared drawer in the actual web shell."""
from playwright.sync_api import sync_playwright, expect
from test_desktop import desktop


def test_native_library_cards_and_tabbed_editor(desktop):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1600, "height": 980})
        try:
            page.goto(desktop["url"])
            page.wait_for_function("window.okestreSettings && state.projects.length > 0")
            project = page.evaluate("state.projects[0].id")
            page.evaluate("id=>selectProject(id)", project)
            page.evaluate("window.okestreSettings.openSection('skills')")
            panel = page.locator('[data-settings-tab-panel="skills"], .ok-skills-dock')
            cards = panel.locator(".ok-native-skill-card")
            expect(cards).to_have_count(12)
            expect(cards.filter(has_text='Fluxogramas · criação e edição visual')).to_have_count(1)
            assert cards.nth(0).bounding_box()["y"] == cards.nth(1).bounding_box()["y"]
            assert panel.locator(".ok-skills").bounding_box()["width"] <= 1201
            cards.filter(has_text="harness-req").first.click()
            drawer = page.locator(".ok-skills-dock")
            expect(drawer).to_be_visible()
            surface = page.locator(".ok-workspace-surface").bounding_box()
            content = page.locator(".content-area").bounding_box()
            box = drawer.bounding_box()
            assert abs(box["x"] + box["width"] - (surface["x"] + surface["width"])) <= 2
            assert box["x"] >= content["x"] + content["width"] - 2
            assert box["width"] <= 421
            assert cards.first.evaluate("""el=>{
                const card=el.getBoundingClientRect(),icon=el.querySelector('.ok-skill-card-icon').getBoundingClientRect(),title=el.querySelector('strong').getBoundingClientRect();
                return getComputedStyle(el).textAlign==='left' && Math.abs(icon.left-title.left)<2 && icon.left-card.left<24;
            }""")
            assert drawer.locator(".ok-tabs:visible").count()==1
            drawer.get_by_role("tab", name="Template", exact=True).click()
            expect(drawer.locator(".ok-skill-source:visible")).to_contain_text("## 19. Checklist")
            expect(drawer.get_by_role("button", name="Salvar skill")).not_to_be_visible()
            drawer.get_by_role("tab", name="Instruções", exact=True).click()
            expect(drawer.locator(".ok-skill-source:visible")).to_contain_text("CONTRATO NATIVO HARNESS")
            drawer.get_by_role("button", name="Fechar painel").click()
            expect(drawer).not_to_be_visible()
            panel.get_by_role("button", name="Nova skill").click()
            expect(drawer).to_be_visible()
            expect(drawer.locator('[data-skill-form] [role="tab"]')).to_have_count(6)
            panel.locator('[name="name"]').fill("layout-test")
            checkbox = panel.locator('[name="enabled"]')
            expect(checkbox).to_be_checked()
            for theme in ("light", "dark"):
                page.evaluate("theme=>document.documentElement.dataset.theme=theme", theme)
                assert checkbox.evaluate("el=>el.getBoundingClientRect().width===18 && el.getBoundingClientRect().height===18")
                checkbox.focus()
                page.keyboard.press("Space")
                expect(checkbox).not_to_be_checked()
                page.keyboard.press("Space")
                expect(checkbox).to_be_checked()
            drawer.get_by_role("tab", name="Instruções", exact=True).click()
            panel.locator('[data-skill-editor-mode="markdown"]').click()
            panel.locator('[name="content"]').fill("Preserve os contratos.")
            drawer.get_by_role("tab", name="Geral", exact=True).click()
            expect(panel.locator('[name="name"]')).to_have_value("layout-test")
            drawer.get_by_role("button", name="Salvar skill").click()
            expect(drawer).not_to_be_visible()
            expect(panel.locator(".ok-skill-row").filter(has_text="/layout-test")).to_be_visible()
            page.set_viewport_size({"width": 540, "height": 900})
            panel.locator(".ok-skill-row").filter(has_text="/layout-test").click()
            expect(drawer).to_be_visible()
            assert drawer.bounding_box()["width"] <= 540
            expect(drawer.get_by_role("button", name="Salvar skill")).to_be_visible()
            drawer.get_by_role("button", name="Fechar painel").click()
            expect(drawer).not_to_be_visible()
            assert page.request.get(desktop["origin"]+"/api/agent/skills/native/invalid").status==404
        finally:
            browser.close()
