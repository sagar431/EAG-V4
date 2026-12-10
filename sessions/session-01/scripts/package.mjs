// Package src/ into dist/devkit-<version>.zip for the Chrome Web Store or sharing.
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createZip } from '../src/lib/binary.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const files = walk(src).filter((p) => !/\.DS_Store$/.test(p)).map((p) => ({ name: relative(src, p).split('\\').join('/'), data: new Uint8Array(readFileSync(p)) }));
const { version } = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'));
mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', `devkit-${version}.zip`);
writeFileSync(out, createZip(files));
console.log(`Wrote ${relative(root, out)} (${files.length} files)`);
