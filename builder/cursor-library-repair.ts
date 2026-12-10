import {cursorTemplates} from '../generation/cursor-library-settings';

export const CURSOR_HOST_PATH = 'lib/okestre-cursor-library.tsx';

/** The formatter can drop the marker comment in older projects. Recognize
 * only the generated host's distinctive structure, never arbitrary imports. */
export function isManagedCursorHost(source: string): boolean {
  return source.includes('OkestreCursorLibraryHost') &&
    source.includes('data-okestre-library-cursor') &&
    source.includes('data-okestre-library-active') &&
    /\bconst\s+MODERN\s*[:=]/.test(source) &&
    /\bconst\s+LEGACY\s*[:=]/.test(source);
}

/** Restore only missing catalog modules referenced by the generated host.
 * Existing user-customized components and all other project files are untouched. */
export function repairCursorLibraryDependencies(files: Map<string, string>): string[] {
  const host = files.get(CURSOR_HOST_PATH);
  if (!host || !isManagedCursorHost(host)) return [];
  const restored: string[] = [];
  for (const match of host.matchAll(/^\s*import\s+([A-Z][A-Za-z0-9_]*)\s+from\s*['"]@\/components\/([A-Z][A-Za-z0-9_]*)(?:\.tsx)?['"]\s*;?/gm)) {
    const [, binding, tag] = match;
    if (binding !== tag || !Object.hasOwn(cursorTemplates, tag)) continue;
    const path = 'components/' + tag + '.tsx';
    if (files.has(path) || files.has('components/'+tag+'.ts') || files.has('components/'+tag+'.jsx') || files.has('components/'+tag+'.js') || files.has('components/'+tag+'/index.tsx') || files.has('components/'+tag+'/index.ts')) continue;
    files.set(path, cursorTemplates[tag]);
    restored.push(path);
  }
  return restored;
}
