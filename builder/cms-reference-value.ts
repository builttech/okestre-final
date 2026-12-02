import { readCmsField } from '@/shared/cms-field-path';

// IDs remain stored as IDs. Only the displayed value traverses the relation.
export function cmsReferenceValue(row: any, path: string, collection: string,
  schema: (slug: string) => any, data: (slug: string) => any[], depth = 0): string {
  if (!row || depth > 8) return '';
  const fields = schema(collection)?.fields ?? [];
  const ref = fields.find((f: any) => f.referenceCollection &&
    (path === f.id || path.startsWith(f.id + '.')));
  if (!ref) return String(readCmsField(row, path) ?? '');
  const raw = readCmsField(row, ref.id);
  const ids = Array.isArray(raw) ? raw : raw == null || raw === '' ? [] : [raw];
  const target = ref.referenceCollection;
  const leaf = path.slice(ref.id.length + 1) || schema(target)?.fields?.find((f: any) => f.type === 'text')?.id;
  return ids.map(id => {
    const related = data(target).find(item => String(item._id) === String(id));
    return related ? leaf ? cmsReferenceValue(related, leaf, target, schema, data, depth + 1) : related._slug ? '/' + related._slug : 'Untitled' : '';
  }).filter(Boolean).join(', ');
}
