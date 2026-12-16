import { buildSourceExport } from './code/project/source-export';
import { approveDelivery } from './code/project/delivery';
self.onmessage = async (event) => {
  const { id, files, name, runtimeRange } = event.data;
  try {
    const built = await buildSourceExport(files, { name, runtimeRange, now: new Date('2026-01-01T00:00:00Z') });
    self.postMessage({ id, built: await approveDelivery(built) });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'Falha ao preparar o front-end.' });
  }
};
