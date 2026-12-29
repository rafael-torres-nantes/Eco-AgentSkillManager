import * as fs from 'node:fs';
import * as path from 'node:path';
import { Conversa, DestinoConta, OpcaoEsgotamento } from './tipos';

const REGEX_ID_CONVERSA = /^[A-Za-z0-9-]+$/;

export class Conversas {
  private readonly pastaBase: string;

  constructor(pasta: string) {
    this.pastaBase = path.resolve(pasta);
  }

  private caminhoDoArquivo(id: string): string {
    if (typeof id !== 'string' || !REGEX_ID_CONVERSA.test(id)) {
      throw new Error('Identificador de conversa inválido.');
    }
    const destino = path.resolve(this.pastaBase, `${id}.json`);
    const prefixo = this.pastaBase.endsWith(path.sep)
      ? this.pastaBase
      : `${this.pastaBase}${path.sep}`;
    if (!destino.startsWith(prefixo)) {
      throw new Error('Caminho de conversa fora da pasta permitida.');
    }
    return destino;
  }

  salvar(conversa: Conversa): void {
    const caminho = this.caminhoDoArquivo(conversa.id);
    fs.mkdirSync(this.pastaBase, { recursive: true });
    const registro: Conversa = {
      ...conversa,
      atualizadaEm: new Date().toISOString(),
    };
    fs.writeFileSync(caminho, JSON.stringify(registro, null, 2), 'utf8');
  }

  carregar(id: string): Conversa | undefined {
    const caminho = this.caminhoDoArquivo(id);
    if (!fs.existsSync(caminho)) {
      return undefined;
    }
    try {
      const conteudo = fs.readFileSync(caminho, 'utf8');
      return JSON.parse(conteudo) as Conversa;
    } catch {
      return undefined;
    }
  }

  listar(): Conversa[] {
    if (!fs.existsSync(this.pastaBase)) {
      return [];
    }
    const arquivos = fs.readdirSync(this.pastaBase).filter((nome) => nome.endsWith('.json'));
    const lista: Conversa[] = [];
    for (const nome of arquivos) {
      const id = nome.slice(0, -5);
      if (!REGEX_ID_CONVERSA.test(id)) {
        continue;
      }
      const conversa = this.carregar(id);
      if (conversa) {
        lista.push(conversa);
      }
    }
    return lista.sort((a, b) => (b.atualizadaEm ?? '').localeCompare(a.atualizadaEm ?? ''));
  }
}

export function aoEsgotar(
  conversa: Conversa,
  destinos: readonly DestinoConta[],
  repositorio: Conversas
): { conversa: Conversa; opcoes: OpcaoEsgotamento[] } {
  const atualizada: Conversa = {
    ...conversa,
    estado: 'esgotada',
  };
  repositorio.salvar(atualizada);

  const opcoes: OpcaoEsgotamento[] = [];
  for (const destino of destinos) {
    if (!destino.logada) {
      continue;
    }
    const mesmoProvedor = destino.provedor === conversa.provedor;
    const mesmaConta = (destino.conta ?? '') === (conversa.conta ?? '');
    if (mesmoProvedor && mesmaConta) {
      continue;
    }

    const mesmaConversa = conversa.provedor === 'claude' && destino.provedor === 'claude';
    const rotulo =
      destino.provedor === 'claude' && destino.conta
        ? `Continuar na conta ${destino.rotulo}`
        : `Continuar no ${destino.rotulo}`;

    opcoes.push({
      provedor: destino.provedor,
      conta: destino.conta,
      rotulo,
      mesmaConversa,
    });
  }

  return { conversa: atualizada, opcoes };
}

export function formatarHistoricoParaPrompt(conversa: Conversa, novoPedido: string): string {
  if (!conversa.mensagens.length) {
    return novoPedido;
  }
  const linhas = conversa.mensagens.map((msg) => {
    const autor = msg.de === 'voce' ? 'Usuário' : 'Assistente';
    return `${autor}: ${msg.texto}`;
  });
  return [
    'Histórico da conversa anterior para continuar o trabalho:',
    ...linhas,
    '',
    `Pedido atual: ${novoPedido}`,
  ].join('\n');
}
