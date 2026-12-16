import {TurnCheckpoint} from '@/ai/agent/checkpoint';
import {useState} from 'react';
import {useAtomValue} from 'jotai';
import {selectedNodeAtom,codeAtom} from '@/code/stores/store';
import {activeFilePathAtom} from '@/code/project/active-file-store';
import {projectFS,projectVersionAtom} from '@/code/project/project-fs';
import {modifyProjectFile} from '@/code/project/modify-file';
import {businessActionBinding} from '@/code/project/business-actions';
import {parseVisualConfig,VISUAL_ACTIONS_PATH} from '@/code/project/visual-project';
import {ToolSection,ToolRow,ToolSelect} from '../controls';

export default function BusinessActionTool(){
 const id=useAtomValue(selectedNodeAtom),path=useAtomValue(activeFilePathAtom),code=useAtomValue(codeAtom);
 useAtomValue(projectVersionAtom);const [error,setError]=useState('');
 if(!id)return null;
 const binding=businessActionBinding(code,id);
 let actions:string[]=[];let configurationError='';
 try{actions=parseVisualConfig(projectFS.readFile(VISUAL_ACTIONS_PATH)).actions.map(a=>a.id);}catch(e){configurationError=(e as Error).message;}
 const save=(next:string)=>{
  if(next===binding)return;
  const checkpoint=new TurnCheckpoint();checkpoint.begin();
  try{if(modifyProjectFile(path,source=>businessActionBinding(source,id,next))===null)throw Error('Não foi possível vincular a ação.');setError('');}
  catch(e){setError((e as Error).message);}finally{checkpoint.end();}
 };
 return <div data-business-action-tool><ToolSection title="Ação do sistema" defaultOpen={false}>
  <ToolRow label="Ação" hideCreateVariable><ToolSelect ariaLabel="Ação do sistema" value={binding} onChange={save} options={[{value:'',label:'Sem ação'},...actions.map(value=>({value,label:value})),...(binding&&!actions.includes(binding)?[{value:binding,label:binding+' (não configurada)'}]:[])]}/></ToolRow>
  <p className="text-[10px]">Crie ações em Configurar projeto → Ações HTTP. A ação selecionada será incluída na exportação.</p>
  {(error||configurationError)&&<p role="alert">{error||configurationError}</p>}
 </ToolSection></div>;
}
