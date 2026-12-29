import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '../..');
const barra = raiz.replaceAll('\\', '/');
const pasta = mkdtempSync(path.join(tmpdir(), 'contagens-'));
const saida = path.join(pasta, 'providers.mjs');
buildSync({
  stdin: { contents: `export * from '${barra}/src/providers/McpTreeProvider'; export * from '${barra}/src/providers/AgentTreeProvider'; export { IconService } from '${barra}/src/services/IconService'; export * as falso from 'vscode';`, resolveDir: raiz },
  bundle: true, format: 'esm', platform: 'node', outfile: saida, logLevel: 'silent', alias: { vscode: path.join(aqui, 'vscode-falso.mjs') },
});
const { McpTreeProvider, AgentTreeProvider, IconService, falso } = await import(pathToFileURL(saida).href);

IconService.init(raiz);
const gemini = path.join(pasta, 'gemini');
const claude = path.join(pasta, 'claude');
for (const p of [path.join(gemini, 'um'), claude]) mkdirSync(p, { recursive: true });
writeFileSync(path.join(pasta, 'mcp.json'), JSON.stringify({ mcpServers: { a: { command: 'x' }, b: { command: 'y' } } }));
writeFileSync(path.join(claude, 'agente.md'), '---\nname: agente\ndescription: d\n---\n');
Object.assign(falso.config, { 'claude.mcpConfigPath': path.join(pasta, 'mcp.json'), 'gemini.mcpPath': gemini, 'claude.agentsPath': claude, 'gemini.agentsPath': claude });

test('duas cargas juntas e refresh no meio não duplicam nem cortam a contagem', async () => {
  const casos = [[new McpTreeProvider(), 'loadServers', 'totalServers', 3], [new AgentTreeProvider(), 'loadAgents', 'totalAgents', 2]];
  for (const [provider, carregar, total, esperado] of casos) {
    const cargas = [provider[carregar](), provider[carregar]()];
    provider.refresh();
    await Promise.all(cargas);
    assert.equal(provider[total], esperado);
  }
});
