import fs from 'node:fs';
import path from 'node:path';
const file=path.join(process.argv[2],'src/code/project/project-fs.ts');
const s=fs.readFileSync(file,'utf8');
const anchor='export function syncBuiltInCodeComponents(fs: InMemoryProjectFS): void {';
if(s.split(anchor).length!==2)throw Error('StarRating sync contract changed');
fs.writeFileSync(file,"import { PREVIOUS_STAR_RATING_COMPONENT, PREVIOUS_REFINED_STAR_RATING_COMPONENT } from './default-code-components/StarRating';\n"+s.replace(anchor,anchor+"\n  if ([PREVIOUS_STAR_RATING_COMPONENT, PREVIOUS_REFINED_STAR_RATING_COMPONENT].includes(fs.readFile('components/StarRating.tsx') ?? '')) fs.writeFile('components/StarRating.tsx', STAR_RATING_COMPONENT);"));
