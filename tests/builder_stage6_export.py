"""Re-export the four contract references via the packaged editor worker."""
import base64, hashlib, json, os, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from okestre_desktop.builder import BuilderManager

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'outputs'
BUNDLE=Path(os.environ.get('STAGE6_BUNDLE',OUT/'builder-stage6-validated')).resolve()
WORK=Path(os.environ.get('STAGE6_WORK',OUT/'stage6-proof')).resolve()
assert WORK.is_relative_to(OUT) and WORK!=OUT
def references():
    site={
        'app/layout.tsx':"""import './globals.css';
export const metadata={title:'Ateliê',description:'Projetos de arquitetura'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}""",
        'app/globals.css':"""body{margin:0;background:white;color:#112233;font:16px Arial,sans-serif}main{padding:24px}h1{font-size:32px} @media(prefers-color-scheme:dark){body{background:#112233;color:white}} @media(max-width:767px){h1{font-size:24px}}""",
        'app/page.tsx':"""export default function Page(){return <main data-id="site"><h1 data-id="heading">Ateliê</h1><p>Projetos de arquitetura</p><a href="/sobre">Sobre</a></main>}""",
        'app/sobre/page.tsx':"""export default function About(){return <main><h1>Sobre o ateliê</h1><a href="/">Início</a></main>}"""}
    # Local test assets from the pinned Next installation. No external requests.
    font=OUT/'stage5-final/app-export/node_modules/next/dist/next-devtools/server/font/geist-latin.woff2'
    encoded=base64.b64encode(font.read_bytes()).decode('ascii')
    site['app/globals.css']+="@font-face{font-family:Reference;src:url(data:font/woff2;base64,"+encoded+") format('woff2')}main p{font-family:Reference}"
    svg=b'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>'
    image='data:image/svg+xml;base64,'+base64.b64encode(svg).decode('ascii')
    site['app/page.tsx']=site['app/page.tsx'].replace('</main>','<img src="'+image+'" width="24" height="24" alt="Marca"/></main>')
    yield 'institutional-site',site
    for name,path in [('component-library','stage3-standalone/.stage3-proof'),('data-application','stage4-standalone/.stage4-proof'),('administrative-interface','stage5-final')]:
        yield name,json.loads((OUT/path/'fixture.json').read_text(encoding='utf8'))

def run():
    WORK.mkdir(exist_ok=True)
    worker=next((BUNDLE/'editor/assets').glob('okestre-source-export-worker-*.js'))
    with tempfile.TemporaryDirectory(dir=WORK,ignore_cleanup_errors=True) as tmp,sync_playwright() as pw:
        manager=BuilderManager(Path(tmp),'http://127.0.0.1:45678')
        manager.bundle=BUNDLE
        try:
            ready=manager.start(1,'Acceptance')
            browser=pw.chromium.launch()
            page=browser.new_page()
            page.goto(ready['url'])
            for name,raw in references():
                if os.environ.get('STAGE6_SITE_ONLY') and name!='institutional-site':
                    continue
                def generate():
                    result=page.evaluate("""([url,files])=>new Promise((resolve,reject)=>{
                      const worker=new Worker(url,{type:'module'});
                      const timer=setTimeout(()=>{worker.terminate();reject(Error('timeout'))},90000);
                      worker.onmessage=e=>{clearTimeout(timer);worker.terminate();resolve(e.data)};
                      worker.onerror=e=>{clearTimeout(timer);worker.terminate();reject(Error(e.message))};
                      worker.postMessage({files,id:1,name:'Site',runtimeRange:'^0.0.32'});
                    })""",['/assets/'+worker.name,raw])
                    assert not result.get('error'),(name,result.get('error'))
                    built=result['built']
                    return {**{k:v.encode() for k,v in built['files'].items()},**{k:base64.b64decode(v) for k,v in built['assets'].items()}}
                files=generate()
                page.reload()
                again=generate()
                assert files==again,(name,[k for k in files if files[k]!=again.get(k)])
                if os.environ.get('STAGE6_COMPARE')=='1':
                    expected=json.loads((WORK/(name+'.json')).read_text())
                    assert expected=={k:hashlib.sha256(v).hexdigest() for k,v in files.items()},name
                    print(name,len(files),'identical to prior build',flush=True)
                    continue
                dest=WORK/name
                dest.mkdir(exist_ok=False)
                for key,value in again.items():
                    p=(dest/key).resolve()
                    assert p.is_relative_to(dest)
                    p.parent.mkdir(parents=True,exist_ok=True)
                    p.write_bytes(value)
                (WORK/(name+'.json')).write_text(json.dumps({k:hashlib.sha256(v).hexdigest() for k,v in files.items()}))
                print(name,len(files),'identical',flush=True)
            browser.close()
        finally:
            manager.close()
if __name__=='__main__':
    run()
