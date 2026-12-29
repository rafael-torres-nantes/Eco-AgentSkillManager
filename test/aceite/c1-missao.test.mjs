import test from 'node:test';
import assert from 'node:assert/strict';
import { nucleo } from './nucleo.mjs';
const n = await nucleo();

const claude = (percent) => JSON.stringify({ type: 'system', subtype: 'init' }) + '\n' + JSON.stringify({
  type: 'assistant', message: { content: [{ type: 'text', text: 'uso' }] },
  usage_report: { session: {}, rate_limits: { limits: [
    { kind: 'five_hour', group: 'session', percent, resets_at: '2026-12-30T00:14:31Z', severity: 'normal', is_active: true },
    { kind: 'seven_day', group: 'weekly', percent: 10, resets_at: null, severity: 'normal', is_active: true } ] } } });

test('Claude: percentual usado vira restante, com a renovação', () => {
  const c = n.lerCotaClaude(claude(38));
  assert.equal(c.estado, 'ok');
  assert.deepEqual(c.janelas.map((j) => j.restante), [62, 90]);
  assert.equal(c.janelas[0].renovaEm, '2026-12-30T00:14:31Z');
  assert.equal(c.janelas[1].renovaEm, null);
});
test('Antigravity: cada grupo e janela aparece com o restante', () => {
  const c = n.lerCotaAgy(JSON.stringify({ status: 'SUCCESS', command: { name: 'usage', data: { groups: [
    { name: 'Gemini Models', buckets: [
      { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.8696, reset_time: '2027-01-03T20:10:42Z' },
      { id: 'gemini-5h', window: '5h', remaining_fraction: 0.7962, reset_time: '2026-12-30T00:14:31Z' }] },
    { name: 'Claude and GPT models', buckets: [{ id: '3p-5h', window: '5h', remaining_fraction: 1 }] }] } } }));
  assert.equal(c.estado, 'ok');
  assert.deepEqual(c.janelas.map((j) => j.restante), [87, 80, 100]);
  assert.match(c.janelas[0].nome, /Gemini/);
});
const codex = (reset) => 'linha quebrada\n' + JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', rate_limits: {
  primary: { used_percent: 13, window_minutes: 300, resets_at: reset }, secondary: { used_percent: 5, window_minutes: 10080, resets_at: reset } } } });
test('Codex: lê o registro local', () => {
  const c = n.lerCotaCodex(codex(2000), 1_000_000);
  assert.equal(c.estado, 'ok');
  assert.deepEqual(c.janelas.map((j) => j.restante), [87, 95]);
});
test('sem dado, dado quebrado ou vencido vira "sem leitura", nunca número', () => {
  const casos = [n.lerCotaClaude(''), n.lerCotaClaude('{"type":"assistant","usage_report":{"rate_limits":null}}'),
    n.lerCotaClaude('{"type":"assistant","usage_report":{"rate_limits":{"limits":[{"kind":"five_hour","resets_at":null}]}}}'),
    n.lerCotaAgy('erro de rede'), n.lerCotaAgy('{"status":"ERROR"}'), n.lerCotaCodex('', 0), n.lerCotaCodex(codex(2000), 3_000_000)];
  for (const c of casos) {
    assert.equal(c.estado, 'sem-leitura');
    assert.deepEqual(c.janelas, []);
    assert.ok(c.motivo.length > 5);
  }
});
