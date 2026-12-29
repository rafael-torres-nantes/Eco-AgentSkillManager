import { EscolhaModelo, Modelo } from './tipos';

export const MODELOS: readonly Modelo[] = [
  { id: 'claude-haiku-5-5', provedor: 'claude', rotulo: 'Claude Haiku 5.5' },
  { id: 'claude-sonnet-5-6', provedor: 'claude', rotulo: 'Claude Sonnet 5.6' },
  { id: 'claude-opus-5-6', provedor: 'claude', rotulo: 'Claude Opus 5.6' },
  { id: 'gemini-4-neon-high', provedor: 'antigravity', rotulo: 'Gemini 4 Neon' },
  { id: 'gemini-4-carbon-high', provedor: 'antigravity', rotulo: 'Gemini 4 Carbon' },
  { id: 'gemini-4-hydrogen-high', provedor: 'antigravity', rotulo: 'Gemini 4 Hydrogen' },
  { id: 'gpt-6.3-astra', provedor: 'codex', rotulo: 'GPT 6.3 Astra' },
];

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function temPalavra(textoNormalizado: string, palavras: readonly string[]): boolean {
  return palavras.some((palavra) => {
    const escapada = palavra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escapada}(?:$|[^a-z0-9])`).test(textoNormalizado);
  });
}

function temExpressao(textoNormalizado: string, expressoes: readonly RegExp[]): boolean {
  return expressoes.some((rx) => rx.test(textoNormalizado));
}

const PALAVRAS_OPUS = [
  'arquitetura',
  'arquitetural',
  'decisao',
  'decisoes',
  'investigue',
  'investigar',
  'investigacao',
  'causa',
  'diagnostique',
  'diagnostico',
  'estrategia',
  'tradeoff',
  'trade-off',
] as const;

const EXPRESSOES_GEMINI = [
  /(?:^|[^a-z0-9])todos\s+os\s+arquivos(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])muitos\s+arquivos(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])varios\s+arquivos(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])arquivos\s+da\s+pasta(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])pasta\s+inteira(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])repositorio\s+inteiro(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])todo\s+o\s+repositorio(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])todos\s+os\s+documentos(?:$|[^a-z0-9])/,
  /(?:^|[^a-z0-9])leia\s+todos(?:$|[^a-z0-9])/,
] as const;

const PALAVRAS_HAIKU = [
  'renomeie',
  'renomear',
  'acento',
  'acentos',
  'ortografia',
  'typo',
  'formatar',
  'formate',
  'indentacao',
  'indente',
  'espacamento',
  'pontuacao',
  'virgula',
  'capitalizacao',
] as const;

export function escolherModelo(pedido: string): EscolhaModelo {
  const texto = normalizar(typeof pedido === 'string' ? pedido : '');

  if (texto.trim().length > 0) {
    if (temPalavra(texto, PALAVRAS_OPUS)) {
      return {
        provedor: 'claude',
        modelo: 'claude-opus-5-6',
        motivo: 'Pedido envolve arquitetura, decisão técnica ou investigação de causa.',
      };
    }

    if (temExpressao(texto, EXPRESSOES_GEMINI)) {
      return {
        provedor: 'antigravity',
        modelo: 'gemini-4-neon-high',
        motivo: 'Pedido pede leitura ampla de vários arquivos ao mesmo tempo.',
      };
    }

    if (temPalavra(texto, PALAVRAS_HAIKU)) {
      return {
        provedor: 'claude',
        modelo: 'claude-haiku-5-5',
        motivo: 'Ajuste pequeno e mecânico, resolvido rápido com modelo leve.',
      };
    }
  }

  return {
    provedor: 'claude',
    modelo: 'claude-sonnet-5-6',
    motivo: 'Tarefa geral de código e implementação, melhor atendida pelo Sonnet.',
  };
}
