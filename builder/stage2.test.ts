import {describe,it,expect,vi} from 'vitest';
import ts from 'typescript';
import {parseVisualConfig,visualActionsSource,inspectVisualProject,VISUAL_ACTIONS_PATH} from './visual-project';
import {scaffoldBusinessActions} from './business-actions';
import {logicalBorderBoxSize} from '@/editor/tools/text-dimension-measure';
import {textAutoWidthPatch} from '@/editor/tools/text-fit-width';
const action={id:'saveCustomer',method:'POST' as const,path:'/customers',body:'json' as const};
const config={version:1 as const,actions:[action]};
describe('stage 2 visual configuration',()=>{
 it('roundtrips explicit HTTP configuration',()=>expect(parseVisualConfig(JSON.stringify(config))).toEqual(config));
 it.each(['https://external.test','//external.test','/../secret','/%2e%2e/secret','/a b','/a#b'])('rejects invalid API path %s',path=>expect(()=>parseVisualConfig(JSON.stringify({version:1,actions:[{...action,path}]}))).toThrow());
 it('rejects duplicate IDs and incompatible GET bodies',()=>{
  expect(()=>parseVisualConfig(JSON.stringify({version:1,actions:[action,action]}))).toThrow();
  expect(()=>parseVisualConfig(JSON.stringify({version:1,actions:[{...action,method:'GET'}]}))).toThrow();
 });
 it('diagnoses configuration errors without changing project files',()=>{
  const files={[VISUAL_ACTIONS_PATH]:'broken','app/page.tsx':'<button data-revyme-action="missing" />'};
  const before=JSON.stringify(files);expect(inspectVisualProject(files).length).toBeGreaterThanOrEqual(2);expect(JSON.stringify(files)).toBe(before);
 });
 it('exports visual actions while preserving application owned registry',()=>{
  const files={[VISUAL_ACTIONS_PATH]:JSON.stringify(config),'app/page.tsx':'<button data-revyme-action="saveCustomer" />','app/layout.tsx':'export default ()=> <html><body /></html>','integrations/actions.ts':'export const actions={custom:()=>42};'};
  files['app/layout.tsx']='export default ()=> <html><body>Page</body></html>';
  const result=scaffoldBusinessActions(files);expect(result['integrations/actions.ts']).toBe(files['integrations/actions.ts']);expect(result['integrations/visual-actions-generated.ts']).toContain('/customers');expect(result['app/revyme-business-runtime.tsx']).toContain('visualActions');
 });
 it('generated action sends repeated form values and abort signal through the API client',async()=>{
  const apiRequest=vi.fn(async()=>({ok:true}));const source=ts.transpileModule(visualActionsSource(config),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports:any={};new Function('require','exports',source)(()=>({apiRequest}),exports);
  const data=new FormData();data.append('tag','one');data.append('tag','two');const signal=new AbortController().signal;
  await exports.visualActions.saveCustomer({data,signal});expect(apiRequest).toHaveBeenCalledWith('/customers',{method:'POST',body:{tag:['one','two']},signal,credentials:'include'});
 });
});
describe('text dimensions',()=>{
 it('removes physical and logical text padding when fitting',()=>{
  const styles={padding:'8px',paddingTop:'2px',paddingBottom:'3px',paddingInlineStart:'7px',paddingBlockEnd:'4px'};
  const patch=textAutoWidthPatch({type:'motion.p'},styles,false);for(const key of Object.keys(styles))expect(patch[key]).toBe('0px');expect(patch.width).toBe('max-content');
 });
 it('preserves container padding',()=>expect(textAutoWidthPatch({type:'div'},{padding:'8px'},false)).toEqual({}));
 it('reports logical content-box plus borders and padding without zoom multiplication',()=>expect(logicalBorderBoxSize({width:'7px',height:'13px',boxSizing:'content-box',paddingTop:'8px',paddingBottom:'8px',borderLeftWidth:'1px',borderRightWidth:'1px'})).toEqual({width:9,height:29}));
 it('does not count border-box padding twice',()=>expect(logicalBorderBoxSize({width:'7px',height:'29px',boxSizing:'border-box',paddingTop:'8px',paddingBottom:'8px'})).toEqual({width:7,height:29}));
});
