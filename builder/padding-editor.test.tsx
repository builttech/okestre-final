import React,{useState} from 'react';
import {afterEach,it,expect,vi} from 'vitest';
import {render,cleanup,fireEvent,screen} from '@testing-library/react';
vi.mock('@/code/stores/preset-store',async()=>{const {atom}=await import('jotai');return {presetTokensAtom:atom([{name:'space-md',label:'Medium',category:'spacing',value:'16px'}])};});
import PaddingEditor from './PaddingEditor';
function Harness(){const [values,set]=useState<[string,string,string,string]>(['4px','8px','12px','20px']);return <><PaddingEditor values={values} onChangeSides={set}/><output>{JSON.stringify(values)}</output></>;}
afterEach(cleanup);
it('groups without changing values and changes only the edited axis',()=>{
 render(<Harness/>);
 fireEvent.click(screen.getByRole('button',{name:'Padding individual'}));
 expect(screen.getByRole('status').textContent).toBe('["4px","8px","12px","20px"]');
 const x=screen.getByRole('textbox',{name:'Padding Horizontal'});
 fireEvent.focus(x);fireEvent.change(x,{target:{value:'24'}});fireEvent.blur(x);
 expect(screen.getByRole('status').textContent).toBe('["4px","24px","12px","24px"]');
});
it('binds an individual preset, preserves the other sides and keeps the token on blur',()=>{
 render(<Harness/>);
 fireEvent.click(screen.getByRole('button',{name:'Aplicar preset Direita'}));
 fireEvent.click(screen.getByRole('button',{name:/Medium/}));
 const input=screen.getByRole('textbox',{name:'Padding Direita'});
 fireEvent.focus(input);fireEvent.blur(input);
 expect(screen.getByRole('status').textContent).toBe('["4px","var(--space-md)","12px","20px"]');
});
it('applies a preset to both sides of an axis',()=>{
 render(<Harness/>);
 fireEvent.click(screen.getByRole('button',{name:'Padding individual'}));
 fireEvent.click(screen.getByRole('button',{name:'Aplicar preset Vertical'}));
 fireEvent.click(screen.getByRole('button',{name:/Medium/}));
 expect(screen.getByRole('status').textContent).toBe('["var(--space-md)","8px","var(--space-md)","20px"]');
});
