import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { nucleo } from './nucleo.mjs';
const n = await nucleo();
const destinos = [
  { provedor: 'claude', conta: 'dev', rotulo: 'Dev', logada: true }, { provedor: 'claude', conta: 'rafael', rotulo: 'Rafael', logada: true },
  { provedor: 'antigravity', rotulo: 'Gemini', logada: true }, { provedor: 'codex', rotulo: 'Codex', logada: false } ];

test('reconhece a cota esgotada do Claude', () => {
  for (const e of [{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1 } }, { type: 'assistant', error: 'rate_limit', message: { content: [] } }])
    assert.ok(n.interpretarLinha('claude', JSON.stringify(e)).some((x) => x.tipo === 'cota-esgotada'));
  assert.ok(!n.interpretarLinha('claude', JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning' } })).some((x) => x.tipo === 'cota-esgotada'));
});
test('salva a conversa, oferece os destinos e não troca sozinho', () => {
  const pasta = mkdtempSync(path.join(tmpdir(), 'conversas-'));
  const antes = { id: 'c1', provedor: 'claude', conta: 'dev', modelo: 'claude-sonnet-5-6', sessao: 's1', mensagens: [{ de: 'voce', texto: 'liste os arquivos' }] };
  const r = n.aoEsgotar(antes, destinos, new n.Conversas(pasta));
  assert.equal(r.conversa.conta, 'dev');
  assert.equal(r.conversa.provedor, 'claude');
  assert.equal(r.conversa.estado, 'esgotada');
  assert.deepEqual(r.opcoes.map((o) => [o.rotulo, o.mesmaConversa]), [['Continuar na conta Rafael', true], ['Continuar no Gemini', false]]);
  const salva = new n.Conversas(pasta).carregar('c1');
  assert.deepEqual(salva.mensagens, antes.mensagens);
  assert.equal(salva.estado, 'esgotada');
});
test('identificador de conversa não escapa da pasta', () => {
  const c = new n.Conversas(mkdtempSync(path.join(tmpdir(), 'conversas-')));
  assert.throws(() => c.salvar({ id: '../fora', mensagens: [] }));
  assert.equal(c.carregar('nao-existe'), undefined);
});
