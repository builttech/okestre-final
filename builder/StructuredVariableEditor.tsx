import { useEffect, useRef, useState } from 'react';
import { CodeComponentControlField } from '@/editor/tools/ComponentPropsTool/CodeComponentControlField';
import { ToolRow } from '@/editor/controls';
import { resolveVariableEditor } from '@/editor/controls/variable-editor-registry';
import { UnifiedControlProvider } from '@/editor/controls/unified';
import { getVariableType } from '@/editor/controls/variable-types';
import RichInlineEditor from '@/editor/ui/RichInlineEditor';
import type { ComponentControlDef } from '@/code/components/controls-parser';
import { moveStructuredItem, newStructuredItem, structuredValue, type StructuredSchema, type StructuredField } from '@/code/features/structured-variables';

function Field({ field, value, onChange }: { field: StructuredField; value: any; onChange: (value: any) => void }) {
  const text = value != null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
  const change = (v: string) => {
    if (field.default && typeof field.default === 'object') { try { onChange(JSON.parse(v)); } catch { /* incomplete input */ } return; }
    onChange(field.type === 'number' ? Number(v) || 0 : field.type === 'toggle' ? v === 'true' : v);
  };
  const property = getVariableType(field.type)?.controlProperty;
  const Atom = property ? resolveVariableEditor(property) : null;
  if (Atom && property) return <ToolRow label={field.label}><UnifiedControlProvider property={property} mode="variableDefault" externalValue={text} externalOnChange={change} hideLabel><Atom mode="variableDefault" externalValue={text} externalOnChange={change} hideLabel /></UnifiedControlProvider></ToolRow>;
  if (field.type === 'formattedText') return <ToolRow label={field.label}><RichInlineEditor html={text} onCommit={change} label={field.label} /></ToolRow>;
  const type = ({ number: 'number', toggle: 'toggle', color: 'color', option: 'select', icon: 'select', image: 'upload', file: 'upload' } as Record<string, string>)[field.type] ?? 'text';
  const def = { type, label: field.label, default: field.default, options: field.options, min: field.min, max: field.max, step: field.step, ...(field.type === 'nativeIcon' ? { library: 'native-icon-data' } : field.type === 'icon' ? { library: 'lucide' } : {}) } as ComponentControlDef;
  return <ToolRow label={field.label}><CodeComponentControlField controlDef={def} value={text} onChange={change} nested /></ToolRow>;
}

export default function StructuredVariableEditor({ schema, value, onChange }: { schema: StructuredSchema; value: string; onChange: (value: string) => void }) {
  const [optimistic, setOptimistic] = useState<any>(null);
  const signature = useRef(value);
  const pending = useRef<string[]>([]);
  useEffect(() => {
    if (signature.current === value) return;
    signature.current = value;
    const index = pending.current.indexOf(value);
    if (index >= 0 && index < pending.current.length - 1) { pending.current = pending.current.slice(index + 1); return; }
    pending.current = []; setOptimistic(null);
  }, [value]);
  let data: any;
  try { data = optimistic ?? structuredValue(value, schema.kind); } catch { return <p role="alert">Este valor é uma expressão dinâmica. Desvincule a expressão antes de editar os itens.</p>; }
  const commit = (next: any) => { const serialized = JSON.stringify(next); pending.current.push(serialized); setOptimistic(next); onChange(serialized); };
  const fields = (row: any, change: (next: any) => void) => schema.fields.map(field => <Field key={field.name} field={field} value={row[field.name] ?? field.default} onChange={v => change({ ...row, [field.name]: v })} />);
  if (schema.kind === 'group') return <div className="flex flex-col gap-2" data-structured-group>{fields(data, commit)}</div>;
  const items = data as Record<string, any>[];
  const labelField = schema.fields.find(f => f.type === 'plainText') ?? schema.fields[0];
  return <div className="flex flex-col gap-2 w-full" data-structured-repeater>
    {items.map((row, i) => <details key={row.__itemKey || i} className="border border-[var(--border-light)] rounded p-2" open>
      <summary className="cursor-pointer text-xs">{String(row[labelField?.name] ?? `Item ${i + 1}`)}</summary>
      <div className="flex gap-2 my-2 text-xs">
        <button type="button" aria-label={`Mover item ${i + 1} para cima`} disabled={i === 0} onClick={() => commit(moveStructuredItem(items, i, i - 1))}>↑</button>
        <button type="button" aria-label={`Mover item ${i + 1} para baixo`} disabled={i === items.length - 1} onClick={() => commit(moveStructuredItem(items, i, i + 1))}>↓</button>
        <button type="button" onClick={() => { const next = [...items]; next.splice(i + 1, 0, newStructuredItem(schema, row)); commit(next); }}>Duplicar</button>
        <button type="button" onClick={() => commit(items.filter((_, index) => i !== index))}>Excluir</button>
      </div>
      <div className="flex flex-col gap-2">
        {!!schema.variants?.length && <ToolRow label="Variante inicial"><select aria-label={`Variante inicial do item ${i+1}`} className="w-full rounded border border-[var(--border-light)] bg-[var(--bg-primary)] p-1 text-xs" value={row.__variant ?? ''} onChange={event => {
          const next={...row}; if(event.target.value)next.__variant=event.target.value;else delete next.__variant;
          commit(items.map((old,index)=>i===index?next:old));
        }}>
          <option value="">Herdar do componente</option>
          {row.__variant && !schema.variants.some(v=>v.name===row.__variant) && <option value={row.__variant} disabled>Variante indisponível: {row.__variant}</option>}
          {schema.variants.map(v=><option key={v.name} value={v.name}>{v.label}{v.interactionType ? ' · '+v.interactionType : ''}</option>)}
        </select></ToolRow>}
        {fields(row, next => commit(items.map((old, index) => i === index ? next : old)))}
      </div>
    </details>)}
    {!items.length && <p className="text-xs text-[var(--text-secondary)]">Nenhum item.</p>}
    <button type="button" className="border border-[var(--border-light)] rounded p-2 text-xs" onClick={() => commit([...items, newStructuredItem(schema)])}>+ Adicionar item</button>
  </div>;
}
