import {getDefaultStore} from 'jotai';
import {projectFS,projectVersionAtom} from '@/code/project/project-fs';
import {TurnCheckpoint} from '@/ai/agent/checkpoint';
import {flushNow} from '@/code/mutation/mutation-queue';
import {isCanvasBusy} from '@/code/stores/agent-run-lock-store';
import {isViewerMode} from '@/code/stores/viewer-mode-store';
import {triggerAutosave} from '@/backend/autosave';
import {parseVisualConfig,VISUAL_ACTIONS_PATH,type VisualConfig} from './visual-project';

export function saveVisualConfig(config:VisualConfig,expected:string|null):void{
 if(isViewerMode()||isCanvasBusy())throw Error('Aguarde a edição terminar ou abra o projeto em modo de edição.');
 const valid=parseVisualConfig(JSON.stringify(config));flushNow();
 const current=projectFS.readFile(VISUAL_ACTIONS_PATH);
 if(current!==expected)throw Error('As ações mudaram desde que você começou a editar. Recarregue a configuração antes de salvar.');
 parseVisualConfig(current);
 const checkpoint=new TurnCheckpoint();checkpoint.begin();
 try{projectFS.writeFile(VISUAL_ACTIONS_PATH,JSON.stringify(valid,null,2)+'\n');getDefaultStore().set(projectVersionAtom,v=>v+1);}
 finally{checkpoint.end();}
 triggerAutosave({force:true});
}
