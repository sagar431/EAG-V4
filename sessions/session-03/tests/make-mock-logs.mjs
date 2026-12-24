// Writes MOCK example logs for the 3 demos to logs/mock/ (git-ignored) to preview the log format.
// These are NOT real runs: the model, web APIs and Chrome are all fakes. Real logs come from Export log in the extension.
import { mkdirSync, writeFileSync } from 'node:fs';
import { transcriptToMarkdown, transcriptToJson } from '../extension/src/lib/log.js';
import { DEMOS, runDemo } from './helpers/demos.mjs';

const dir = new URL('../logs/mock/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const demo of DEMOS) {
  const { run } = await runDemo(demo);
  const md = transcriptToMarkdown(run, { title: `MOCK DevKit Agent log: ${demo.id} (fake model, not a real run)` });
  writeFileSync(new URL(`${demo.id}.md`, dir), md);
  writeFileSync(new URL(`${demo.id}.json`, dir), JSON.stringify({ mock: true, ...transcriptToJson(run) }, null, 2));
  console.log(`logs/mock/${demo.id}.md  ${run.ok ? 'ok' : `FAILED: ${run.error}`}`);
}
