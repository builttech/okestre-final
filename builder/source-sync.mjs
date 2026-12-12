// One running snapshot and one latest pending state; never an unbounded queue.
export function createLatestSync(run) {
  let running = null;
  let revision = 0;
  let completed = 0;
  return {
    changed() { revision++; },
    dirty() { return revision !== completed || running !== null; },
    flush() {
      if (running) return running;
      running = (async () => {
        do {
          const target = revision;
          await run();
          completed = target;
        } while (completed !== revision);
      })().finally(() => { running = null; });
      return running;
    },
  };
}
