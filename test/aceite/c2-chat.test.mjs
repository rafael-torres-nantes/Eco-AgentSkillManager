import test from 'node:test';
import assert from 'node:assert/strict';
import { nucleo } from './nucleo.mjs';
const n = await nucleo();
const sid = '0f8fad5b-d9cb-469f-a165-70867728950e';

test('Claude Sonnet 5.6 na conta escolhida, só leitura por padrão', () => {
  const c = n.montarComando({ provedor: 'claude', modelo: 'claude-sonnet-5-6', pasta: 'C:/p', pastaDaConta: 'C:/contas/rafael' });
  assert.equal(c.env.CLAUDE_CONFIG_DIR, 'C:/contas/rafael');
  assert.equal(c.args[c.args.indexOf('--model') + 1], 'claude-sonnet-5-6');
  assert.equal(c.args[c.args.indexOf('--output-format') + 1], 'stream-json');
  assert.equal(c.args[c.args.indexOf('--permission-mode') + 1], 'plan');
  assert.ok(!('CLAUDE_CONFIG_DIR' in n.montarComando({ provedor: 'claude', modelo: 'claude-sonnet-5-6', pasta: 'C:/p' }).env));
});
test('continua a mesma conversa e só edita quando liberado', () => {
  const c = n.montarComando({ provedor: 'claude', modelo: 'claude-sonnet-5-6', pasta: 'C:/p', sessao: sid, podeEditar: true });
  assert.equal(c.args[c.args.indexOf('--resume') + 1], sid);
  assert.equal(c.args[c.args.indexOf('--permission-mode') + 1], 'acceptEdits');
});
test('nenhum provedor recebe a permissão total', () => {
  for (const provedor of ['claude', 'antigravity', 'codex']) for (const podeEditar of [false, true]) {
    const { args } = n.montarComando({ provedor, modelo: n.MODELOS.find((m) => m.provedor === provedor).id, pasta: 'C:/p', podeEditar });
    assert.doesNotMatch(args.join(' '), /dangerously|bypass|danger-full-access/i);
  }
});
test('recusa modelo e sessão fora do formato (injeção de comando)', () => {
  assert.throws(() => n.montarComando({ provedor: 'claude', modelo: 'x & calc.exe', pasta: 'C:/p' }));
  assert.throws(() => n.montarComando({ provedor: 'claude', modelo: 'claude-sonnet-5-6', pasta: 'C:/p', sessao: 'a & calc.exe' }));
});
test('a resposta do Claude vira texto na tela', () => {
  const eventos = [
    { type: 'system', subtype: 'init', session_id: sid },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'README.md' }, { type: 'tool_use', name: 'Glob' }] } },
    { type: 'result', subtype: 'success', is_error: false, result: 'README.md', session_id: sid },
  ].flatMap((e) => n.interpretarLinha('claude', JSON.stringify(e)));
  assert.equal(eventos.find((e) => e.tipo === 'sessao').id, sid);
  assert.equal(eventos.filter((e) => e.tipo === 'texto').map((e) => e.texto).join(''), 'README.md');
  assert.equal(eventos.at(-1).tipo, 'fim');
  assert.deepEqual(n.interpretarLinha('claude', 'lixo que não é JSON'), []);
});
