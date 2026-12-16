import {it,expect} from 'vitest';
import {parse} from '@babel/parser';
import {CATEGORIES,CREATIVE_CATEGORIES} from '@/shared/insert-items/element-data';
import {getInsertItem} from '@/shared/insert-items/insert-item-lookup';
import * as templates from '@/code/project/default-code-components';
it('resolves every catalog entry and parses native TSX',()=>{
 const items=[...CATEGORIES,...CREATIVE_CATEGORIES].flatMap(c=>c.sections.flatMap(s=>s.items));
 const sources=Object.entries(templates).filter(([key])=>key.endsWith('_COMPONENT'));
 console.log('catalogue',items.length,new Set(items.map(i=>i.id)).size,sources.length);
 expect(items.length).toBeGreaterThan(0);
 expect(sources.length).toBeGreaterThan(0);
 for(const item of items){
   expect(item.id).toBeTruthy();
   expect(getInsertItem(item.id)?.id).toBe(item.id);
   expect(item.name.trim(),item.id).toBeTruthy();
 }
 for(const [name,code] of sources){
   const ast=parse(String(code),{sourceType:'module',plugins:['typescript','jsx']});
   expect(ast.program.body.some(n=>n.type==='ExportDefaultDeclaration'||n.type==='ExportNamedDeclaration'),name).toBe(true);
 }
},60000);
