import {expect,it} from 'vitest';
import {getToolbarItemConfig} from '@/canvas/drag/toolbar-item-config';
import {parseComponentControlsMeta} from '../components/controls-parser';
import {InMemoryProjectFS,createEmptyProject,installBuiltInCodeComponent,syncBuiltInCodeComponents,listBuiltInCodeComponents} from './project-fs';
const routes={
 button:'ButtonElement','button-outline':'ButtonOutline','button-ghost':'ButtonGhost','button-soft':'ButtonSoft',
 checkbox:'Checkbox','cs-checkbox':'Checkbox',radio:'Radio','cs-radio':'Radio','cs-chip':'Chip',
 'cs-choicebox':'Choicebox','cs-choiceboxInline':'ChoiceboxInline','cs-choiceboxDescription':'ChoiceboxDescription'
};
for(const [route,tag] of Object.entries(routes)){
 it(route+' inserts the original Code Component '+tag,()=>{
  const fs=new InMemoryProjectFS(createEmptyProject());
  expect(getToolbarItemConfig(route)?.elementType).toBe(tag);
  expect(installBuiltInCodeComponent(fs,tag)).toBe(true);
  const source=fs.readFile('components/'+tag+'.tsx')!;
  expect(source).toBeTruthy();
  expect(parseComponentControlsMeta(source)?.controls).toBeTruthy();
  if(tag.startsWith('Choicebox')){
   expect(parseComponentControlsMeta(source)?.controls.items.type).toBe('objectList');
   expect(fs.readFile('components/Radio.tsx')).toBeTruthy();
   expect(fs.readFile('components/Checkbox.tsx')).toBeTruthy();
  }
 });
}
it('does not expose any of the experimental Design masters as built-ins',()=>{
 const names=['DesignButtonSolid','DesignButtonOutline','DesignButtonGhost','DesignButtonSoft','DesignCheckbox','DesignRadio','DesignChip','DesignChoicebox','DesignChoiceboxInline','DesignChoiceboxDescription','DesignChoiceOption'];
 const registry=listBuiltInCodeComponents().map(c=>c.tag);
 const fs=new InMemoryProjectFS(createEmptyProject());
 for(const tag of names){expect(registry).not.toContain(tag);expect(installBuiltInCodeComponent(fs,tag)).toBeNull();}
});
it('preserves previously saved design masters and page references during sync',()=>{
 const fs=new InMemoryProjectFS(createEmptyProject());
 const master='export default function DesignButtonSolid(){return <button data-id="root">Meu botão</button>}';
 const page="import DesignButtonSolid from '@/components/DesignButtonSolid'; export default function Page(){return <div data-id=\"page\"><DesignButtonSolid data-id=\"button\"/></div>}";
 fs.writeFile('components/DesignButtonSolid.tsx',master);fs.writeFile('components/ExistingPage.tsx',page);
 syncBuiltInCodeComponents(fs);
 expect(fs.readFile('components/DesignButtonSolid.tsx')).toBe(master);expect(fs.readFile('components/ExistingPage.tsx')).toBe(page);
 expect(installBuiltInCodeComponent(fs,'ButtonElement')).toBe(true);
 expect(fs.readFile('components/DesignButtonSolid.tsx')).toBe(master);
});
