import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, '../..');
const barra = (p) => p.replaceAll('\\', '/');
const saida = path.join(mkdtempSync(path.join(tmpdir(), 'painel-')), 'painel.mjs');
buildSync({
  stdin: { contents: `export * from '${barra(raiz)}/src/hub/HubPanel'; export * from '${barra(raiz)}/src/hub/index'; export * as falso from 'vscode';`, resolveDir: raiz },
  bundle: true, format: 'esm', platform: 'node', outfile: saida, logLevel: 'silent', alias: { vscode: path.join(aqui, 'vscode-falso.mjs') },
});
const { HubPanel, montarComando, interpretarLinha, lerCotaClaude, falso } = await import(pathToFileURL(saida).href);

function abrir(pasta = mkdtempSync(path.join(tmpdir(), 'guarda-'))) {
  HubPanel.instancia = undefined;
  falso.espaco.pastas = [{ uri: { fsPath: raiz } }];
  HubPanel.abrir({ extensionUri: { fsPath: raiz }, extensionPath: raiz, storageUri: { fsPath: pasta }, globalStorageUri: { fsPath: pasta }, subscriptions: [] });
  const painel = HubPanel.instancia;
  const chamadas = [];
  painel.processos.executarChat = (opcoes, pedido, retorno) => { chamadas.push({ opcoes, pedido, ...retorno }); return true; };
  painel.processos.pararChat = () => undefined;
  falso.enviadas.length = 0;
  return { painel, chamadas, pasta, manda: (m) => painel.tratarMensagem(m) };
}
const pedir = (texto, extra = {}) => ({ tipo: 'enviar', texto, modo: 'escolher', provedor: 'claude', modelo: 'claude-sonnet-5-6', conta: 'dev', ...extra });

test('cota esgotada continua esgotada depois do fim, reabre assim, e segue na outra conta com a mesma sessão', async () => {
  const { chamadas, pasta, manda } = abrir();
  await manda(pedir('liste os arquivos'));
  chamadas[0].aoEvento({ tipo: 'sessao', id: 'sess-1' });
  chamadas[0].aoEvento({ tipo: 'texto', texto: 'parte' });
  chamadas[0].aoEvento({ tipo: 'cota-esgotada' });
  chamadas[0].aoEncerrar(1, false);
  assert.equal(chamadas.length, 1, 'não troca sozinho');

  const outra = abrir(pasta);
  assert.equal(outra.painel.conversaAtual.estado, 'esgotada');
  assert.equal(outra.painel.opcoesEsgotadas[0].rotulo, 'Continuar na conta Rafael');
  await outra.manda({ tipo: 'continuar-em', provedor: 'claude', conta: 'rafael', mesmaConversa: true });
  assert.equal(outra.chamadas[0].opcoes.sessao, 'sess-1');
  assert.match(outra.chamadas[0].opcoes.pastaDaConta, /claude-rafael/);
  assert.equal(outra.chamadas[0].pedido, 'liste os arquivos');
});
test('ir para outra IA leva o histórico, na tela e no pedido', async () => {
  const { painel, chamadas, manda } = abrir();
  await manda(pedir('primeiro pedido'));
  chamadas[0].aoEvento({ tipo: 'texto', texto: 'primeira resposta' });
  chamadas[0].aoEncerrar(0, false);
  await manda(pedir('segundo pedido', { provedor: 'antigravity', modelo: 'gemini-4-neon-high' }));
  assert.match(chamadas[1].pedido, /primeira resposta[\s\S]*segundo pedido/);
  assert.equal(chamadas[1].opcoes.sessao, undefined);
  assert.equal(painel.conversaAtual.mensagens.length, 3);
});
test('execução antiga não escreve na conversa nova nem no painel fechado', async () => {
  const { painel, chamadas, manda } = abrir();
  await manda(pedir('um'));
  await manda({ tipo: 'nova-conversa' });
  await manda(pedir('dois'));
  falso.enviadas.length = 0;
  chamadas[0].aoEvento({ tipo: 'texto', texto: 'atrasado' });
  chamadas[0].aoEncerrar(null, true);
  assert.deepEqual(falso.enviadas, []);
  assert.equal(painel.emExecucao, true);
  painel.panel.dispose();
  assert.doesNotThrow(() => { chamadas[1].aoEvento({ tipo: 'texto', texto: 'x' }); chamadas[1].aoEncerrar(null, true); });
});
test('sem pasta aberta recusa, em vez de trabalhar na pasta da extensão', async () => {
  const { chamadas, manda } = abrir();
  falso.espaco.pastas = undefined;
  await assert.rejects(manda(pedir('liste')), /Abra uma pasta/);
  assert.equal(chamadas.length, 0);
});
test('Codex retomado respeita a permissão da tela', () => {
  const args = (podeEditar) => montarComando({ provedor: 'codex', modelo: 'gpt-6.3-astra', pasta: 'C:/p', sessao: 'abc', podeEditar }).args;
  assert.ok(args(false).includes('sandbox_mode=read-only'));
  assert.ok(args(true).includes('sandbox_mode=workspace-write'));
});
test('aviso de limite não vira resposta', () => {
  const eventos = interpretarLinha('claude', JSON.stringify({ type: 'assistant', error: 'rate_limit', message: { content: [{ type: 'text', text: 'You have hit your limit' }] } }));
  assert.deepEqual(eventos.map((e) => e.tipo), ['cota-esgotada']);
});
test('nomes reais das janelas do Claude aparecem em português', () => {
  const limits = ['session', 'weekly_all'].map((kind) => ({ kind, percent: 10, resets_at: null }));
  const cota = lerCotaClaude(JSON.stringify({ usage_report: { rate_limits: { limits } } }));
  assert.deepEqual(cota.janelas.map((j) => j.nome), ['Janela de 5h', 'Janela semanal']);
});
test('o cartão mostra a conta realmente logada na pasta', async () => {
  const { painel } = abrir();
  const vazio = { encontrado: true, codigo: 0, stdout: '', stderr: '', expirou: false };
  painel.processos.rodarCaptura = async (_p, args) => (args[0] === 'auth' ? { ...vazio, stdout: '{"loggedIn":true,"email":"a@exemplo.com"}' } : vazio);
  const cartao = await painel.processos.lerCotaContaClaude({ id: 'dev', rotulo: 'Dev', pasta: '' });
  assert.equal(cartao.email, 'a@exemplo.com');
  assert.equal(cartao.status, 'sem-leitura');
});
test('Gemini recebe a lista de arquivos e o limite de leitura, e permissão negada não termina calada', async () => {
  const { chamadas, manda } = abrir();
  await manda(pedir('resuma', { provedor: 'antigravity', modelo: 'gemini-4-neon-high' }));
  assert.match(chamadas[0].pedido, /só de leitura[\s\S]*soma\.py[\s\S]*resuma/);
  const fim = interpretarLinha('antigravity', JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: '', denied_actions: [{ action: 'command' }] } }));
  assert.ok(fim.some((e) => e.tipo === 'erro'));
});
test('conta deslogada aparece como sem login, não como falha de leitura', async () => {
  const { painel } = abrir();
  painel.processos.rodarCaptura = async (_programa, args) => ({ encontrado: true, expirou: false, stderr: '', stdout: args[0] === 'auth' ? '{"loggedIn":false}' : '' });
  const cartao = await painel.processos.lerCotaContaClaude({ id: 'dev', rotulo: 'Dev', pasta: '~/.claude-dev' });
  assert.equal(cartao.status, 'sem-login');
});
