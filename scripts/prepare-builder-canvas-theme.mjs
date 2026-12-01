// Canvas surfaces are presentation-only; never write styles to project files.
import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
function patch(file,edit){
 const full=path.join(root,'src',file),old=fs.readFileSync(full,'utf8').replace(/\r\n/g,'\n');
 const next=edit(old);if(next===old)throw Error('Canvas theme contract changed: '+file);
 fs.writeFileSync(full,next);
}
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Expected unique anchor: '+a);return s.replace(a,()=>b);}
patch('canvas/canvas-theme.ts',s=>{
 // The sandbox surface needs the same declarations as the transformed content.
 // #sandbox-root exists only in the isolated canvas document, not editor chrome.
 if(s.split('[data-content-root] {${m[2]}}').length!==2)throw Error('Theme extractor changed');
 return s.replaceAll('[data-content-root] {${m[1]}}','[data-content-root], #sandbox-root {${m[1]}}')
         .replaceAll('[data-content-root] {${m[2]}}','[data-content-root], #sandbox-root {${m[2]}}');
});
patch('canvas/Renderer.ts',s=>replace(s,'  const t0 = performance.now();\n  _sigCache = new Map();',`  // A component master is edited against the project's page background.
  // Do not apply a fill to the component itself: transparency and variant
  // styles must remain intact, and page navigation must restore editor chrome.
  container.toggleAttribute('data-project-component-canvas', code?.includes('variantConfig') ?? false);
  const t0 = performance.now();
  _sigCache = new Map();`));
patch('canvas-sandbox/index.html',s=>replace(s,'      html, body, #sandbox-root { width: 100%; height: 100%; overflow: hidden; background-color: transparent; }',`      html, body, #sandbox-root { width: 100%; height: 100%; overflow: hidden; background-color: transparent; }
      /* Component editing has no page artboard. Use the project background
         behind every variant, without changing the editor chrome or JSX. */
      #sandbox-root:has(> [data-content-root][data-project-component-canvas]) {
        background-color: var(--color-background, var(--color-surface, transparent));
      }
      /* A page without a local fill still previews the website background.
         Zero specificity means explicit page fills/gradients remain in charge. */
      :where([data-content-root]:not([data-project-component-canvas]) > [data-viewport]:not([data-overlay-portal])) {
        background-color: var(--color-background, var(--color-surface, transparent));
      }
      :where([data-content-root]) { color: var(--color-text, inherit); }`));
patch('canvas-sandbox/sandbox/style-handlers.ts',s=>{
 s=replace(s,'    contentRoot.style.setProperty(propName, value);',`    contentRoot.style.setProperty(propName, value);
    // The untransformed backdrop shares live preset changes during a drag.
    if (contentRoot.parentElement?.id === 'sandbox-root') contentRoot.parentElement.style.setProperty(propName, value);`);
 return replace(s,'    for (const p of toRemove) contentRoot.style.removeProperty(p);',`    for (const p of toRemove) {
      contentRoot.style.removeProperty(p);
      if (contentRoot.parentElement?.id === 'sandbox-root') contentRoot.parentElement.style.removeProperty(p);
    }`);
});
patch('canvas/canvas-theme.test.ts',s=>s.replaceAll('[data-content-root] {','[data-content-root], #sandbox-root {').replace('/\\[data-content-root\\] \\{/g','/\\[data-content-root\\], #sandbox-root \\{/g'));
console.log('Project background applied to component canvas and unfilled page artboards.');
