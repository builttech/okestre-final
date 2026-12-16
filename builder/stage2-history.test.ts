import {it,expect} from 'vitest';
import {projectFS,resetProjectFS} from '../project/project-fs';
import {PROJECT_HISTORY_ENABLED,initHistory,pushHistoryImmediate,undo,redo,finishPendingRestore,restoreSnapshot,getHistoryState} from './history';
it('supports bounded undo/redo and explicit saved-version recovery',()=>{
 const path='app/page.tsx';resetProjectFS(new Map([[path,'initial']]));initHistory('initial',()=>{},()=>path);
 expect(PROJECT_HISTORY_ENABLED).toBe(true);projectFS.writeFile(path,'changed');pushHistoryImmediate('changed');
 expect(undo()).toBe(true);finishPendingRestore();expect(projectFS.readFile(path)).toBe('initial');
 expect(redo()).toBe(true);finishPendingRestore();expect(projectFS.readFile(path)).toBe('changed');
 restoreSnapshot(new Map([[path,'recovered']]),{activeFile:path,autosave:false});expect(projectFS.readFile(path)).toBe('recovered');const entries=getHistoryState().undoSize;pushHistoryImmediate('recovered');expect(getHistoryState().undoSize).toBe(entries);
});
