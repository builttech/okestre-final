import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
function patch(file,edit){
 const full=path.join(root,'src',file),old=fs.readFileSync(full,'utf8').replace(/\r\n/g,'\n');
 const next=edit(old);if(next===old)throw Error('Avatar contract changed: '+file);
 fs.writeFileSync(full,next);
}
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Expected unique anchor: '+a);return s.replace(a,()=>b);}
patch('code/project/project-fs.ts',s=>{
 const marker='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
 return "import { PREVIOUS_AVATAR_COMPONENT } from './default-code-components/Avatar';\n"+replace(s,marker,marker+`
  if (fs.readFile('components/Avatar.tsx') === PREVIOUS_AVATAR_COMPONENT)
    fs.writeFile('components/Avatar.tsx', AVATAR_COMPONENT);`);
});
patch('editor/controls/UploadControl.tsx',s=>{
 // Add an explicit reset to single-image controls. Reuse native theme styling.
 return replace(s,'      {/* Native media picker (Unsplash / upload / URL) — self-closes on select. */}',`
      {usesMediaPicker && value && (
        <button type="button" aria-label="Remove image" title="Remove image"
          onClick={() => onChange('')}
          className="mt-1 px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-sm">
          Remove image
        </button>
      )}
      {/* Native media picker (Unsplash / upload / URL) — self-closes on select. */}`);
});
