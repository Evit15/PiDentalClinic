import { existsSync, linkSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Local operational state only. No credentials or patient data. An unapproved
// checkout has no marker. Never clear or regenerate a consumed authorization.
const root = fileURLToPath(
  new URL('../../.release-tracking/', import.meta.url),
);
export function retryGate(directory = root) {
  return oneTimeGate(directory, 'b07-pg18-retry-once');
}
export function serverBindingGate(directory = root) {
  return oneTimeGate(directory, 'b07-pg18-server-binding-once');
}
function oneTimeGate(directory, name) {
  const ready = join(directory, name + '.ready');
  const used = join(directory, name + '.lock');
  function available() {
    if (existsSync(used)) return false;
    const file = lstatSync(ready, { throwIfNoEntry: false });
    return file?.isFile() === true && file.size === 0 && file.nlink === 1;
  }
  return {
    available,
    claim() {
      if (!available()) return false;
      // Atomic no-overwrite operation, including for concurrent processes.
      try {
        linkSync(ready, used);
        return true;
      } catch {
        return false;
      }
    },
  };
}
