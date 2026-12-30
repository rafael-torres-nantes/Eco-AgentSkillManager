import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const casa = mkdtempSync(path.join(tmpdir(), 'atalhos-'));
process.env.USERPROFILE = process.env.HOME = casa;

const novaSkill = (...partes) => {
  const skill = path.join(casa, ...partes);
  mkdirSync(skill, { recursive: true });
  writeFileSync(path.join(skill, 'SKILL.md'), `---\nname: ${path.basename(skill)}\ndescription: x\n---\n`);
  return skill;
};
const atalho = (alvo, ...partes) => {
  const caminho = path.join(casa, ...partes);
  mkdirSync(path.dirname(caminho), { recursive: true });
  symlinkSync(alvo, caminho, 'junction');
  return caminho;
};

// Mesmo desenho da máquina real: a pasta do Gemini é um atalho para a do Claude.
const claude = path.join(casa, '.claude', 'skills');
const gemini = path.join(casa, '.gemini', 'config', 'skills');
novaSkill('.claude', 'skills', 'comum');
const original = novaSkill('.agents', 'skills', 'caveman');
atalho(original, '.claude', 'skills', 'caveman');
atalho(claude, '.gemini', 'config', 'skills');

const saida = path.join(casa, 'extensao.mjs');
const fonte = raiz.replaceAll('\\', '/');
buildSync({
  stdin: {
    contents: `
      export { activate } from '${fonte}/src/extension';
      export { SkillTreeProvider, SkillTreeItem } from '${fonte}/src/providers/SkillTreeProvider';
      export { RoutineTreeProvider } from '${fonte}/src/providers/RoutineTreeProvider';
      export { caixas, commands, config, window, workspace } from 'vscode';`,
    resolveDir: raiz,
  },
  bundle: true, format: 'esm', platform: 'node', outfile: saida, logLevel: 'silent',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  alias: { vscode: path.join(raiz, 'test/regressao/vscode-falso.mjs') },
});
const { activate, SkillTreeProvider, SkillTreeItem, RoutineTreeProvider, caixas, commands, config, window, workspace } = await import(pathToFileURL(saida).href);
activate({ extensionPath: raiz, subscriptions: [] });

const carregar = async () => {
  const lista = new SkillTreeProvider();
  await lista.loadAllSkills();
  return lista.skills;
};
const nomes = (skills, ecossistema) => skills.filter((s) => s.ecosystem === ecossistema).map((s) => s.id);

/** Aciona o comando de excluir e devolve a pergunta feita e o que foi enviado à Lixeira. */
const excluir = async (ecossistema, id, escolher) => {
  const skillData = (await carregar()).find((s) => s.ecosystem === ecossistema && s.id === id);
  assert.ok(skillData, `${id} deveria estar na lista do ${ecossistema}`);
  const enviados = [];
  let pergunta;
  window.showWarningMessage = async (texto, opcoes, ...botoes) => { pergunta = { texto, opcoes, botoes }; return escolher(botoes); };
  workspace.fs = { delete: async (uri) => { enviados.push(uri.fsPath); } };
  await commands.executeCommand('agentSkillManager.deleteSkill', { skillData });
  return { ...pergunta, enviados };
};
const confirmar = (botoes) => botoes[0];
const cancelar = () => undefined;

test('C1: skill que é atalho aparece nas duas listas e na busca', async () => {
  const skills = await carregar();
  assert.deepEqual(nomes(skills, 'claude'), ['caveman', 'comum']);
  assert.deepEqual(nomes(skills, 'gemini'), ['caveman', 'comum']);

  let oferecidas = [];
  window.showQuickPick = async (itens) => { oferecidas = itens; };
  await commands.executeCommand('agentSkillManager.searchSkills');
  assert.equal(oferecidas.filter((i) => i.detail.endsWith('caveman')).length, 2);
});

test('C2: atalho quebrado ou em círculo não derruba nem trava a lista', { timeout: 10_000 }, async () => {
  const apagada = novaSkill('apagada');
  const quebrado = atalho(apagada, '.claude', 'skills', 'quebrado');
  rmSync(apagada, { recursive: true });
  const circulo = atalho(claude, '.claude', 'skills', 'circulo');
  const scripts = path.join(casa, 'scripts');
  mkdirSync(scripts);
  writeFileSync(path.join(scripts, 'rotina.ps1'), '');
  atalho(scripts, 'scripts', 'circulo');
  config['aiEcosystem.scriptsPath'] = scripts;
  try {
    assert.deepEqual(nomes(await carregar(), 'claude'), ['caveman', 'comum']);
    const rotinas = new RoutineTreeProvider();
    await rotinas.loadScripts();
    assert.equal(rotinas.totalScripts, 1);
  } finally {
    rmSync(quebrado);
    rmSync(circulo);
  }
});

test('C3: excluir um atalho avisa que a original fica', async () => {
  const { texto, enviados } = await excluir('claude', 'caveman', confirmar);
  assert.match(texto, /só o atalho vai para a Lixeira/i);
  assert.ok(texto.includes(original), texto);
  assert.doesNotMatch(texto, /pasta inteira/);
  assert.deepEqual(enviados, [path.join(claude, 'caveman')]);
  assert.ok(existsSync(path.join(original, 'SKILL.md')));
});

test('C4: excluir skill dos dois ecossistemas avisa, e cancelar não muda nada', async () => {
  for (const [ecossistema, pasta] of [['gemini', gemini], ['claude', claude]]) {
    const recusada = await excluir(ecossistema, 'comum', cancelar);
    assert.match(recusada.texto, /Claude e do Gemini/);
    assert.deepEqual(recusada.botoes, ['Excluir dos dois']);
    assert.equal(recusada.opcoes.modal, true);
    assert.deepEqual(recusada.enviados, []);

    const aceita = await excluir(ecossistema, 'comum', confirmar);
    assert.deepEqual(aceita.enviados, [path.join(pasta, 'comum')]);
  }

  // Atalho dentro da pasta compartilhada: as duas coisas valem ao mesmo tempo.
  const ambos = await excluir('gemini', 'caveman', cancelar);
  assert.match(ambos.texto, /só o atalho/i);
  assert.match(ambos.texto, /Claude e do Gemini/);
});

test('C5: skill de um ecossistema só faz a pergunta de sempre', async () => {
  config['gemini.skillsPath'] = path.join(casa, 'gemini-separado');
  novaSkill('gemini-separado', 'comum');
  // Atalho de uma skill só: excluí-lo não mexe no outro lado, mas excluir a original, sim.
  atalho(path.join(claude, 'comum'), 'gemini-separado', 'emprestada');
  novaSkill('.claude', 'skills', 'emprestada-real');
  atalho(path.join(claude, 'emprestada-real'), 'gemini-separado', 'emprestada-real');
  try {
    const { texto, botoes } = await excluir('claude', 'comum', cancelar);
    assert.equal(texto, `Tem certeza que deseja deletar a skill "comum"?\n\nA pasta inteira vai para a Lixeira: ${path.join(claude, 'comum')}`);
    assert.deepEqual(botoes, ['Sim, deletar']);

    const soAtalho = await excluir('gemini', 'emprestada-real', cancelar);
    assert.deepEqual(soAtalho.botoes, ['Sim, deletar']);
    const fonteDosDois = await excluir('claude', 'emprestada-real', cancelar);
    assert.deepEqual(fonteDosDois.botoes, ['Excluir dos dois']);
  } finally {
    delete config['gemini.skillsPath'];
  }
});

test('ligar e desligar skill dos dois avisa que vale para ambos', async () => {
  const avisos = [];
  const avisoAntigo = window.showInformationMessage;
  window.showInformationMessage = async (texto) => { avisos.push(texto); };
  const item = async (ecossistema, id) => new SkillTreeItem((await carregar()).find((s) => s.ecosystem === ecossistema && s.id === id), id, 0, 'skill');
  const caixa = async (ecossistema, id, estado) => caixas.skillsTreeView({ items: [[await item(ecossistema, id), estado]] });
  const comando = async (ecossistema, id) => commands.executeCommand('agentSkillManager.toggleSkill', await item(ecossistema, id));
  try {
    await caixa('gemini', 'comum', 0);
    assert.ok(existsSync(path.join(claude, 'comum', 'SKILL.md.disabled')));
    await caixa('claude', 'comum', 1);
    await caixa('claude', 'comum', 1); // já ligada: nada muda, nada a avisar
    await comando('claude', 'caveman');
    await comando('gemini', 'caveman');
    assert.deepEqual(avisos.splice(0), [
      'Skill "comum" desativada no Claude e no Gemini',
      'Skill "comum" ativada no Claude e no Gemini',
      'Skill "caveman" desativada no Claude e no Gemini',
      'Skill "caveman" ativada no Claude e no Gemini',
    ]);

    // Mesmo nome, pastas diferentes: não é compartilhada. A caixa segue calada, e o comando, com o texto de antes.
    config['gemini.skillsPath'] = path.join(casa, 'gemini-outro');
    novaSkill('gemini-outro', 'comum');
    await caixa('gemini', 'comum', 0);
    assert.ok(existsSync(path.join(claude, 'comum', 'SKILL.md')));
    assert.deepEqual(avisos, []);
    await comando('gemini', 'comum');
    assert.deepEqual(avisos.splice(0), ['Skill "comum" ativada']);

    // Atalho de uma skill só: o arquivo é o mesmo, então vale para os dois nos dois sentidos.
    atalho(original, 'gemini-outro', 'caveman');
    await caixa('gemini', 'caveman', 0);
    await caixa('claude', 'caveman', 1);
    assert.equal(avisos.filter((a) => a.endsWith('no Claude e no Gemini')).length, 2);
  } finally {
    delete config['gemini.skillsPath'];
    window.showInformationMessage = avisoAntigo;
  }
});
