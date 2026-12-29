import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { raiz, ler } from './nucleo.mjs';
const html = ler('media/hub.html'), css = ler('media/hub.css'), js = ler('media/hub.js');
const token = (nome) => css.match(new RegExp(`--${nome}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1];
const luz = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('fundo quase preto, texto legível e destaque próprio', () => {
  assert.ok(luz(token('fundo')) < 0.012);
  assert.ok(contraste(token('texto'), token('fundo')) >= 7);
  assert.ok(contraste(token('texto-fraco'), token('cartao')) >= 4.5);
  assert.ok(contraste(token('destaque'), token('fundo')) >= 4.5);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(token('destaque').slice(i, i + 2), 16));
  assert.ok(!(r > 190 && g > 150 && b < 110), 'amarelo é a cor da marca dele');
});
test('ícones à esquerda com nome acessível e cartões arredondados', () => {
  const barra = html.match(/<nav[\s\S]*?<\/nav>/)[0];
  const botoes = barra.match(/<button[^>]*>/g);
  assert.ok(botoes.length >= 2);
  for (const b of botoes) assert.match(b, /aria-label="[^"]{3,}"/);
  assert.match(css, /--raio:\s*(1[0-6])px/);
});
test('sem a marca dele, sem rede e sem script embutido', () => {
  const tudo = [html, css, js, ...readdirSync(path.join(raiz, 'src/hub')).map((f) => ler('src/hub', f))].join('\n');
  assert.doesNotMatch(tudo, /bianchini|alfred/i);
  assert.doesNotMatch(html + css, /https?:\/\/(?!www\.w3\.org)/);
  assert.match(html, /Content-Security-Policy/);
  assert.doesNotMatch(html, /\son\w+=|<script(?![^>]*src=)/);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write/);
});
