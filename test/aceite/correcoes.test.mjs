import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const barra = raiz.replaceAll('\\', '/');
const saida = path.join(mkdtempSync(path.join(tmpdir(), 'correcoes-')), 'painel.mjs');
buildSync({
  stdin: { contents: `export * from '${barra}/src/hub/HubPanel'; export { interpretarLinha } from '${barra}/src/hub/index'; export * as falso from 'vscode';`, resolveDir: raiz },
  bundle: true, format: 'esm', platform: 'node', outfile: saida, logLevel: 'silent', alias: { vscode: path.join(raiz, 'test/regressao/vscode-falso.mjs') },
});
const { HubPanel, interpretarLinha, falso } = await import(pathToFileURL(saida).href);

function abrir() {
  const pasta = mkdtempSync(path.join(tmpdir(), 'guarda-'));
  HubPanel.instancia = undefined;
  falso.espaco.pastas = [{ uri: { fsPath: raiz } }];
  HubPanel.abrir({ extensionUri: { fsPath: raiz }, extensionPath: raiz, storageUri: { fsPath: pasta }, globalStorageUri: { fsPath: pasta }, subscriptions: [] });
  const painel = HubPanel.instancia;
  const chamadas = [];
  painel.processos.executarChat = (opcoes, pedido, retorno) => { chamadas.push({ opcoes, pedido, ...retorno }); return true; };
  falso.enviadas.length = 0;
  return { painel, chamadas, manda: (m) => painel.tratarMensagem(m) };
}
const resultado = (texto) => interpretarLinha('claude', JSON.stringify({ type: 'result', is_error: true, result: texto }));
const cartaoDev = (renovaEm, nome = 'Janela semanal') => [{ id: 'claude-dev', provedor: 'claude', conta: 'dev', rotulo: 'Claude Dev', status: 'ok', janelas: [{ nome, restante: 0, renovaEm }] }];
const auto = { tipo: 'enviar', texto: 'renomeie esta variável', modo: 'auto' };
const tipos = () => falso.enviadas.map((m) => m.tipo);

test('C1: limite semanal vira cota esgotada em português, sem erro repetido', () => {
  const eventos = resultado("You've hit your weekly limit · resets Dec 31, 3pm (America/Cuiaba) · out of usage credits");
  assert.ok(!eventos.some((e) => e.tipo === 'erro'));
  assert.equal(eventos.find((e) => e.tipo === 'cota-esgotada')?.motivo, 'Limite de uso atingido nesta conta do Claude.');
});
test('C1: falha que não é de cota continua como erro', () => {
  const eventos = resultado('Prompt is too long: context limit exceeded');
  assert.deepEqual(eventos.map((e) => e.tipo), ['erro', 'fim']);
});
test('C2: Auto com a conta em 0% oferece na hora, sem abrir processo nem trocar de conta', async () => {
  const { painel, chamadas, manda } = abrir();
  painel.cartoes = cartaoDev(new Date(Date.now() + 3_600_000).toISOString());
  await manda(auto);
  assert.equal(chamadas.length, 0);
  assert.equal(painel.conversaAtual.conta, 'dev');
  assert.equal(painel.conversaAtual.mensagens[0].texto, auto.texto);
  assert.equal(painel.emExecucao, false);
  assert.deepEqual(tipos(), ['execucao-iniciada', 'cota-esgotada', 'execucao-finalizada']);
  await manda({ tipo: 'continuar-em', provedor: 'claude', conta: 'rafael', mesmaConversa: true });
  assert.equal(chamadas.length, 1);
  assert.match(chamadas[0].pedido, /renomeie esta variável/);
});
test('C2: renovação que já passou deixa o pedido seguir', async () => {
  const { painel, chamadas, manda } = abrir();
  painel.cartoes = cartaoDev(new Date(Date.now() - 60_000).toISOString());
  await manda(auto);
  assert.equal(chamadas.length, 1);
});
test('C2: janela zerada de um modelo só não bloqueia a conta inteira', async () => {
  const { painel, chamadas, manda } = abrir();
  painel.cartoes = cartaoDev(new Date(Date.now() + 3_600_000).toISOString(), 'weekly opus');
  await manda(auto);
  assert.equal(chamadas.length, 1);
});
test('C3: Parar deixa a marca na conversa, com o que já tinha chegado', async () => {
  for (const parcial of ['', 'metade da resposta']) {
    const { painel, chamadas, manda } = abrir();
    await manda({ ...auto, modo: 'escolher', provedor: 'claude', modelo: 'claude-sonnet-5-6', conta: 'dev' });
    if (parcial) chamadas[0].aoEvento({ tipo: 'texto', texto: parcial });
    chamadas[0].aoEncerrar(null, true);
    const ultima = painel.conversaAtual.mensagens.at(-1);
    assert.equal(ultima.de, 'agente');
    assert.ok(ultima.texto.startsWith(parcial));
    assert.match(ultima.texto, /Interrompido\.$/);
  }
});
test('C6: nenhum .env entra no pacote', () => {
  const regras = readFileSync(path.join(raiz, '.vscodeignore'), 'utf8').split(/\r?\n/);
  assert.ok(regras.includes('**/.env*'));
  assert.ok(!regras.some((r) => r.startsWith('!') && r.includes('.env')));
});
