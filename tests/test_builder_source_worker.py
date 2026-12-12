from pathlib import Path
from playwright.sync_api import sync_playwright
from okestre_desktop.builder import BuilderManager

def test_source_export_worker_runs_without_blocking_editor(tmp_path):
 manager=BuilderManager(tmp_path,'http://127.0.0.1:45678')
 try:
  ready=manager.start(1)
  worker=next(Path('outputs/builder-visual/editor/assets').glob('okestre-source-export-worker-*.js'))
  with sync_playwright() as pw:
   browser=pw.chromium.launch(channel='msedge',headless=True)
   try:
    page=browser.new_page();page.goto(ready['url'])
    result=page.evaluate('''async(url)=>{
      let ticks=0;const timer=setInterval(()=>ticks++,5);
      const worker=new Worker(url,{type:'module'});
      try {return await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('worker timeout')),60000);
        worker.onerror=e=>{clearTimeout(timeout);reject(Error(e.message));};
        worker.onmessage=e=>{clearTimeout(timeout);resolve({...e.data,ticks});};
        worker.postMessage({id:1,files:{'app/page.client.tsx':'"use client"; export default function Page(){return <main>Preserved text</main>}'},name:'Test',runtimeRange:'latest'});
      });}finally{clearInterval(timer);worker.terminate();}
    }''',ready['origin']+'/assets/'+worker.name)
    assert not result.get('error'),result
    assert 'Preserved text' in str(result['built']['files'])
    assert result['ticks']>0
   finally:browser.close()
 finally:manager.close()
