import { writeFile } from 'node:fs/promises';
import { contract, createApp } from './app.js';

async function exportContract() {
  const app = await createApp({
    mode: 'test',
    port: 8080,
    databaseUrl: undefined,
  });
  try {
    await writeFile(
      'openapi.json',
      JSON.stringify(contract(app), null, 2) + '\n',
    );
  } finally {
    await app.close();
  }
}
void exportContract();
