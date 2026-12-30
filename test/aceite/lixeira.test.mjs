import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pasta = mkdtempSync(path.join(tmpdir(), 'lixeira-'));
const saida = path.join(pasta, 'servico.mjs');
buildSync({
  stdin: { contents: `export { FileService } from '${raiz.replaceAll('\\', '/')}/src/services/FileService'; export { workspace } from 'vscode';`, resolveDir: raiz },
  bundle: true, format: 'esm', platform: 'node', outfile: saida, logLevel: 'silent', alias: { vscode: path.join(raiz, 'test/regressao/vscode-falso.mjs') },
});
const { FileService, workspace } = await import(pathToFileURL(saida).href);

const novaSkill = (nome) => {
  const skill = path.join(pasta, nome);
  mkdirSync(skill);
  writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: x\n---\n');
  return skill;
};

test('C1: a pasta vai para a Lixeira, sem exclusão definitiva', async () => {
  const skill = novaSkill('c1');
  const chamadas = [];
  workspace.fs = { delete: async (uri, opcoes) => { chamadas.push([uri.fsPath, opcoes]); } };
  await FileService.delete(skill);
  assert.deepEqual(chamadas, [[skill, { recursive: true, useTrash: true }]]);
  assert.ok(existsSync(path.join(skill, 'SKILL.md')), 'só a Lixeira pode tirar a pasta do lugar');
});

test('C2: se a Lixeira recusar, o erro sobe e a pasta fica', async () => {
  const skill = novaSkill('c2');
  workspace.fs = { delete: async () => { throw new Error('sem Lixeira'); } };
  await assert.rejects(FileService.delete(skill), /sem Lixeira/);
  assert.ok(existsSync(path.join(skill, 'SKILL.md')));
});

test('C3: num atalho, só o caminho do atalho é enviado', async () => {
  const original = novaSkill('c3-original');
  const atalho = path.join(pasta, 'c3-atalho');
  symlinkSync(original, atalho, 'junction');
  const enviados = [];
  workspace.fs = { delete: async (uri) => { enviados.push(uri.fsPath); } };
  await FileService.delete(atalho);
  assert.deepEqual(enviados, [atalho]);
  assert.ok(existsSync(path.join(original, 'SKILL.md')));
});

test('C4: a confirmação diz que a pasta vai para a Lixeira', () => {
  const fonte = readFileSync(path.join(raiz, 'src/extension.ts'), 'utf8');
  const comando = fonte.slice(fonte.indexOf("'agentSkillManager.deleteSkill'"), fonte.indexOf("'agentSkillManager.revealInExplorer'"));
  assert.match(comando, /showWarningMessage\([^)]*Lixeira/);
});
