import {test,expect} from 'vitest';
import {getDefaultStore} from 'jotai';
import {injectNodeIntoCache,updateNodeInCache,getCachedNodesMap,nodeTreeStructureVersionAtom} from './store';
test('visual order wakes Layers but ordinary style edits do not',()=>{
 const store=getDefaultStore();
 injectNodeIntoCache({id:'section-sync',type:'section',parentId:'page',children:[],styles:{order:'0'},attrs:{}} as any);
 const before=store.get(nodeTreeStructureVersionAtom);
 updateNodeInCache('section-sync',{order:'2'});
 expect(store.get(nodeTreeStructureVersionAtom)).toBe(before+1);
 expect(getCachedNodesMap().get('section-sync')?.styles.order).toBe('2');
 updateNodeInCache('section-sync',{color:'red',width:'200px',order:'2'});
 expect(store.get(nodeTreeStructureVersionAtom)).toBe(before+1);
 updateNodeInCache('section-sync',{order:''});
 expect(store.get(nodeTreeStructureVersionAtom)).toBe(before+2);
});
