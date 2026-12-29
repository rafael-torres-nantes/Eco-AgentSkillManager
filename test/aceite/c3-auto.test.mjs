import test from 'node:test';
import assert from 'node:assert/strict';
import { nucleo } from './nucleo.mjs';
const n = await nucleo();
const casos = [
  ['renomeie esta variável', 'claude-haiku-5-5'], ['corrija o acento neste título', 'claude-haiku-5-5'],
  ['desenhe a arquitetura do sistema de pagamentos', 'claude-opus-5-6'], ['por que este deploy falha só às vezes? investigue a causa', 'claude-opus-5-6'],
  ['implemente o botão de exportar com teste', 'claude-sonnet-5-6'],
  ['resuma todos os arquivos da pasta docs', 'gemini-4-neon-high'],
];
for (const [pedido, modelo] of casos) test(`"${pedido}" vai para ${modelo}`, () => {
  const r = n.escolherModelo(pedido);
  assert.equal(r.modelo, modelo);
  assert.ok(r.motivo.length >= 15, 'a tela precisa dizer o motivo');
  assert.equal(n.MODELOS.find((m) => m.id === modelo).provedor, r.provedor);
});
test('palavra dentro de outra não engana, e pedido vago vai para o Sonnet', () => {
  assert.equal(n.escolherModelo('faça isso funcionar').modelo, 'claude-sonnet-5-6');
  assert.equal(n.escolherModelo('').modelo, 'claude-sonnet-5-6');
  assert.equal(n.escolherModelo('RENOMEIE a variavel x').modelo, 'claude-haiku-5-5');
});
