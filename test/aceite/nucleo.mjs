// Compila o núcleo do painel (sem VS Code) e o entrega aos testes de aceite.
import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ler = (...partes) => readFileSync(path.join(raiz, ...partes), 'utf8');

export async function nucleo() {
  const saida = path.join(mkdtempSync(path.join(tmpdir(), 'hub-')), 'nucleo.mjs');
  buildSync({ entryPoints: [path.join(raiz, 'src/hub/index.ts')], bundle: true, format: 'esm', platform: 'node', outfile: saida, logLevel: 'silent' });
  return import(pathToFileURL(saida).href);
}
