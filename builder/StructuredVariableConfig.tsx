import { useEffect, useMemo, useState } from 'react';
import { parseComponentInfoFromSource, isStructuralProp } from '@/code/components/component-registry';
import { modifyProjectFile } from '@/code/project/modify-file';
import { projectFS } from '@/code/project/project-fs';
import { flushNow } from '@/code/mutation/mutation-queue';
import { forceCanvasRender } from '@/canvas/node-ops';
import { configureStructuredVariable, editStructuredFields, unlinkStructuredVariable, scopeRepeaterVariants, readStructuredSchemas, structuredTargets, type StructuredKind } from '@/code/features/structured-variables';
import StructuredVariableEditor from './StructuredVariableEditor';

export default function StructuredVariableConfig({ code, file, name, kind, value, onChange }: { code: string; file: string; name: string; kind: StructuredKind; value: string; onChange: (value: string) => void }) {
  const [fields, setFields] = useState<string[]>([]);
  const [targets, setTargets] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const current = revision ? projectFS.readFile(file) ?? code : code;
  const schemas = readStructuredSchemas(current);
  const schema = schemas[name];
  const props = useMemo(() => parseComponentInfoFromSource(file, current, 'structured-config')?.props ?? [], [file, current]);
  const occupied = new Set(Object.entries(schemas).filter(([key]) => key !== name).flatMap(([, s]) => s.fields.map(f => f.name)));
  const choices = props.filter(p => p.name !== name && !occupied.has(p.name) && !isStructuralProp(p.name) && !['group', 'repeater', 'event', 'componentCursor'].includes(p.varType ?? '') && p.defaultValue !== null);
  useEffect(() => { setEditing(false); setConfirmUnlink(false); setFields([]); setTargets([]); setError(''); }, [file, name]);
  const save = (transform: (source: string) => string) => {
    try {
      flushNow();
      const result = modifyProjectFile(file, transform);
      if (!result) throw Error('Não foi possível salvar a configuração.');
      setError(''); setRevision(n => n + 1); setEditing(false); setConfirmUnlink(false); forceCanvasRender();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const buttonClass = 'border border-[var(--border-light)] rounded p-2 text-xs';
  const label = kind === 'group' ? 'grupo' : 'repetidor';
  const toggle = (list: string[], key: string) => list.includes(key) ? list.filter(n => n !== key) : [...list, key];
  if (schema && !editing) return <div className="flex flex-col gap-3 text-xs" data-structured-managed>
    <div className="flex gap-2 flex-wrap">
      <button type="button" className={buttonClass} onClick={() => {setFields(schema.fields.map(f => f.name)); setEditing(true); setError(''); setConfirmUnlink(false);}}>Editar campos</button>
      <button type="button" className={buttonClass} onClick={() => save(source => scopeRepeaterVariants(source))}>Reparar vínculos e estados</button>
      <button type="button" className={buttonClass} onClick={() => setConfirmUnlink(true)}>Desvincular {label}</button>
    </div>
    {confirmUnlink && <div className="flex flex-col gap-2 border border-[var(--border-light)] rounded p-2" role="group" aria-label="Confirmar desvinculação">
      <p>Os campos voltam a usar as variáveis independentes do mestre. {kind === 'repeater' && 'Cada modelo volta a ser um elemento único. '}Os dados da configuração e das instâncias permanecem salvos, mas deixam de controlar os elementos até uma nova vinculação. Depois de desvincular, você também pode remover a variável pelo menu de Variables.</p>
      <div className="flex gap-2"><button type="button" className={buttonClass} onClick={() => save(source => unlinkStructuredVariable(source, name))}>Confirmar desvinculação</button><button type="button" className={buttonClass} onClick={() => setConfirmUnlink(false)}>Cancelar</button></div>
    </div>}
    {error && <p role="alert">{error}</p>}
    <StructuredVariableEditor key={name} schema={schema} value={revision ? props.find(p => p.name === name)?.defaultValue ?? value : value} onChange={onChange} />
  </div>;
  return <div className="flex flex-col gap-3 text-xs" data-structured-config>
    <p>{schema ? 'Adicione ou remova campos. Os valores já salvos e as chaves dos itens permanecem; campos retirados deixam de controlar os elementos.' : 'Escolha as variáveis que pertencem ' + (kind === 'group' ? 'ao grupo' : 'a cada item') + '. Os valores atuais serão usados como padrão.'}</p>
    {!choices.length && <p>Crie primeiro as variáveis nos textos, estilos ou propriedades dos elementos.</p>}
    {choices.map(p => <label key={p.name} className="flex gap-2 items-center"><input type="checkbox" checked={fields.includes(p.name)} onChange={() => setFields(toggle(fields, p.name))} />{p.label || p.name}</label>)}
    {kind === 'repeater' && !schema && <>
      <p>Selecione o elemento modelo. Para abas com conteúdo separado, selecione também o painel correspondente; ambos usarão a mesma lista. Os demais elementos permanecem na página.</p>
      {structuredTargets(current).map(node => <label key={node.id} className="flex gap-2 items-center"><input type="checkbox" checked={targets.includes(node.id)} onChange={() => setTargets(toggle(targets, node.id))} />{node.label}</label>)}
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-2">
      <button type="button" className={buttonClass} disabled={!fields.length || !schema && kind === 'repeater' && !targets.length} onClick={() => save(source => schema ? editStructuredFields(source, name, fields) : configureStructuredVariable(source, name, kind, fields, targets))}>{schema ? 'Salvar campos' : 'Configurar ' + label}</button>
      {schema && <button type="button" className={buttonClass} onClick={() => {setEditing(false); setError('');}}>Cancelar</button>}
    </div>
  </div>;
}
