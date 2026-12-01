import fs from 'node:fs';
import path from 'node:path';

// One durable document per Okestre workspace. Legacy rows are never deleted.
export async function bindProject(store, directory, name) {
  const file = path.join(directory, 'okestre-project.json');
  let id;
  if (fs.existsSync(file)) {
    id = JSON.parse(fs.readFileSync(file,'utf8')).builderProjectId;
    if (typeof id !== 'string' || !store.get(id)) throw new Error('Vínculo do Builder indisponível. Restaure o backup local.');
  } else {
    const candidates = store.list().sort((a,b)=>b.updated-a.updated || a.id.localeCompare(b.id));
    // Prefer a saved document over a newly created, still-empty legacy row.
    id = candidates.find(item=>store.get(item.id)?.project)?.id || candidates[0]?.id || 'okestre';
    if (!candidates.length) store.create(id,{name});
    await store.backupDatabase(true);
    fs.writeFileSync(file+'.tmp',JSON.stringify({version:1,builderProjectId:id},null,2));
    fs.renameSync(file+'.tmp',file);
  }
  store.updateMeta(id,{name});
  await store.backupDatabase();
  return id;
}
