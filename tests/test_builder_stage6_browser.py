"""Run after builder_stage6_export.py and clean Next production builds."""
import hashlib,json,platform,statistics,re
import pytest
from playwright.sync_api import sync_playwright,expect
import test_builder_stage3_browser as components
import test_builder_stage4_browser as data
import test_builder_stage5_browser as admin
from builder_stage6_export import WORK,BUNDLE,references

RAW=dict(references())

@pytest.fixture(scope='module',params=list(RAW))
def project(request,tmp_path_factory):
    name=request.param
    root=WORK/name
    assert (root/'.next/BUILD_ID').is_file()
    for path,sha in json.loads((WORK/(name+'.json')).read_text()).items():
        assert hashlib.sha256((root/path).read_bytes()).hexdigest()==sha,path
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(components,'PROOF',root)
        mp.setattr(components,'BUNDLE',BUNDLE)
        mp.setattr(data,'PROOF',root)
        mp.setattr(data,'BUNDLE',BUNDLE)
        mp.setattr(admin,'BUNDLE',BUNDLE)
        mp.setattr(admin,'PROOF',WORK)
        # Keep preview input outside the generated Next project.
        mp.setattr(components,'INPUT_FILES',RAW[name],raising=False)
        mp.setattr(data,'INPUT_FILES',RAW[name],raising=False)
        mp.setattr(admin,'INPUT_FILES',RAW[name],raising=False)
        if name=='data-application':
            for urls,api in data.live_sites.__wrapped__(tmp_path_factory):
                yield name,urls,api
        elif name=='administrative-interface':
            mp.setattr(admin,'APP_DIR',root,raising=False)
            for urls in admin.sites.__wrapped__():
                yield name,urls,None
        else:
            for urls in components.sites.__wrapped__(tmp_path_factory):
                yield name,urls,None

def site(browser,urls,raw):
    measurements={}
    for surface,url in urls.items():
        page=browser.new_page(viewport={'width':1280,'height':800})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        if surface=='preview':
            page.add_init_script("""window.addEventListener('message',e=>{
            if(e.data?.type==='preview:ready')window.postMessage({type:'preview:project-files',files:Object.entries("""+json.dumps(raw)+""")},location.origin)})""")
        page.goto(url)
        title=page.get_by_role('heading',name='Ateliê',exact=True)
        expect(title).to_be_visible(timeout=20000)
        page.wait_for_function("document.querySelector('main img')?.naturalWidth===24",timeout=10000)
        assert page.evaluate('''async()=> (await document.fonts.load('16px Reference')).some(f=>f.status==='loaded')''')
        if surface=='export':
            expect(page.get_by_alt_text('Marca')).to_have_attribute('src',re.compile(r'^/assets/image-'))
            expect(page).to_have_title('Ateliê')
            expect(page.locator('html')).to_have_attribute('lang','pt-BR')
            expect(page.locator('meta[name=description]')).to_have_attribute('content','Projetos de arquitetura')
        for theme in ['light','dark']:
            page.emulate_media(color_scheme=theme)
            for width in components.WIDTHS:
                page.set_viewport_size({'width':width,'height':800})
                expect(title).to_have_css('font-size','24px' if width<768 else '32px')
                expect(title).to_have_css('color','rgb(255, 255, 255)' if theme=='dark' else 'rgb(17, 34, 51)')
                expect(title).to_have_css('font-family','Arial, sans-serif')
                box=title.bounding_box()
                key=(theme,width)
                if surface=='preview':
                    measurements[key]=box
                else:
                    for dim in box:
                        assert abs(box[dim]-measurements[key][dim])<=2,(key,dim,box,measurements[key])
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors
        page.close()

@pytest.mark.parametrize('engine',['chromium','firefox','webkit'])
def test_contract(project,engine):
    name,urls,api=project
    if name=='administrative-interface':
        return admin.test_visibility(urls,engine)
    if name=='component-library':
        return components.test_interaction_parity(engine,urls)
    if name=='data-application':
        return data.test_data(engine,(urls,api))
    with sync_playwright() as pw:
        browser=getattr(pw,engine).launch()
        try:
            site(browser,urls,RAW[name])
        finally:
            browser.close()

def test_performance(project):
    name,urls,api=project
    samples=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        try:
            for _ in range(3):
                if api:
                    api.items=[data.row]
                    api.invalid=False
                page=browser.new_page(viewport={'width':1280,'height':800},device_scale_factor=1)
                page.add_init_script("""window.vitals={lcp:0,cls:0};
                  let start=-Infinity,last=-Infinity,total=0;
                  new PerformanceObserver(list=>{for(const e of list.getEntries())vitals.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});
                  new PerformanceObserver(list=>{for(const e of list.getEntries()){
                    if(e.hadRecentInput)continue;
                    if(e.startTime-last>=1000||e.startTime-start>=5000){start=e.startTime;total=0}
                    last=e.startTime;total+=e.value;vitals.cls=Math.max(vitals.cls,total)
                  }}).observe({type:'layout-shift',buffered:true});""")
                response=page.goto(urls['export']+('/agents' if name=='administrative-interface' else '/'),wait_until='networkidle')
                assert response.status==200
                page.wait_for_function('vitals.lcp>0',timeout=10000)
                page.wait_for_timeout(1500)
                samples.append(page.evaluate('vitals'))
                page.close()
            medians={key:statistics.median(s[key] for s in samples) for key in ('lcp','cls')}
            report=dict(browser=browser.version,os=platform.platform(),samples=samples,median=medians)
            (WORK/(name+'-metrics.json')).write_text(json.dumps(report,indent=2))
            print(name,report,flush=True)
            assert medians['lcp']<=2500 and medians['cls']<=0.1
        finally:
            browser.close()
