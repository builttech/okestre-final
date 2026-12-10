import {describe,it,expect} from 'vitest';
import {repairLegacyMasterInstanceProps,repairLegacyMasterInstances} from './legacy-master-instance-props';
import {parseJSX} from '../parsing/ast-utils';
const legacy = "import {motion,LayoutGroup} from 'framer-motion';\nimport {withResponsiveProps} from '@revyme/runtime';\nconst variantConfig=[{name:'default'}];\nfunction Button({style,initialVariant='default'}:{style?:React.CSSProperties;initialVariant?:string;layout?:any}){return <LayoutGroup><motion.div layout={true} data-id=\"button-root\" style={{color:'red',...style}} animate={initialVariant}><motion.p data-id=\"text\">Button</motion.p></motion.div></LayoutGroup>}\nexport default withResponsiveProps(Button);";
describe('legacy design master root forwarding',()=>{
 it('restores the instance ID and DOM trigger contract on the root, preserving child and animation',()=>{
  const out=repairLegacyMasterInstanceProps(legacy);
  expect(out).toContain("initialVariant='default', ...rest }");
  expect(out).toContain('data-id="button-root" {...rest} data-mroot="button-root"');
  expect(out).toContain('style={{color:\'red\',...style}} animate={initialVariant}');
  expect(out).toContain('<motion.p data-id="text">Button</motion.p>');
  expect(out).toContain('[key: string]: any;');
  expect(parseJSX(out)).not.toBeNull();
  expect(repairLegacyMasterInstanceProps(out)).toBe(out);
 });
 it('does not change code components or user authored unknown patterns',()=>{
  expect(repairLegacyMasterInstanceProps(legacy.replace('const variantConfig','const otherConfig'))).toBe(legacy.replace('const variantConfig','const otherConfig'));
  const custom=legacy.replace('...style','...someOtherStyle');
  expect(repairLegacyMasterInstanceProps(custom)).toBe(custom);
  const other=legacy.replace('data-id="button-root"','data-id="button-root" {...custom}');
  expect(repairLegacyMasterInstanceProps(other)).toBe(other);
 });
 it('repairs only generated masters in a project and never changes page, styles or CMS',()=>{
  const files=new Map([['components/Button.tsx',legacy],['app/page.client.tsx',legacy],['cms/items.json','[]'],['app/globals.css',':root{}']]);
  expect(repairLegacyMasterInstances(files)).toEqual(['components/Button.tsx']);
  expect(files.get('app/page.client.tsx')).toBe(legacy);
  expect(files.get('cms/items.json')).toBe('[]');
  expect(files.get('app/globals.css')).toBe(':root{}');
  expect(repairLegacyMasterInstances(files)).toEqual([]);
 });
 it('handles trailing commas and an existing rest binding',()=>{
  const comma=legacy.replace("initialVariant='default'}","initialVariant='default',}");
  expect(parseJSX(repairLegacyMasterInstanceProps(comma))).not.toBeNull();
  expect(repairLegacyMasterInstanceProps(comma)).toContain('{...rest}');
  const existing=legacy.replace("initialVariant='default'}","initialVariant='default',...rest}");
  expect(repairLegacyMasterInstanceProps(existing)).toContain('data-id="button-root" {...rest}');
 });
});
