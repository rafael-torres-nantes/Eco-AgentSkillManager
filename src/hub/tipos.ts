export type Provedor = 'claude' | 'antigravity' | 'codex';

export interface JanelaCota {
  nome: string;
  restante: number;
  renovaEm: string | null;
}

export interface Cota {
  estado: 'ok' | 'sem-leitura';
  janelas: JanelaCota[];
  motivo?: string;
}

export interface Modelo {
  id: string;
  provedor: Provedor;
  rotulo: string;
}

export interface EscolhaModelo {
  provedor: Provedor;
  modelo: string;
  motivo: string;
}

export interface OpcoesComando {
  provedor: Provedor;
  modelo: string;
  pasta: string;
  pastaDaConta?: string;
  sessao?: string;
  podeEditar?: boolean;
}

export interface ComandoMontado {
  programa: string;
  args: string[];
  env: Record<string, string>;
  removerEnv?: string[];
  cwd: string;
}

export type EventoStream =
  | { tipo: 'sessao'; id: string }
  | { tipo: 'texto'; texto: string }
  | { tipo: 'cota-esgotada'; motivo?: string; renovaEm?: string | number | null }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'fim'; sucesso?: boolean };

export interface DestinoConta {
  provedor: Provedor;
  conta?: string;
  rotulo: string;
  logada: boolean;
}

export interface OpcaoEsgotamento {
  provedor: Provedor;
  conta?: string;
  rotulo: string;
  mesmaConversa: boolean;
}

export interface MensagemConversa {
  de: 'voce' | 'agente';
  texto: string;
  modelo?: string;
  motivo?: string;
  criadoEm?: string;
}

export interface Conversa {
  id: string;
  provedor: Provedor;
  conta?: string;
  modelo: string;
  sessao?: string;
  estado?: 'ativa' | 'esgotada';
  mensagens: MensagemConversa[];
  atualizadaEm?: string;
}

export interface ContaClaudeConfig {
  id: string;
  rotulo: string;
  pasta: string;
}

export interface CartaoCota {
  /** Conta realmente logada na pasta: o rótulo vem da configuração e pode não bater. */
  email?: string;
  id: string;
  provedor: Provedor;
  conta?: string;
  rotulo: string;
  status: 'carregando' | 'ok' | 'sem-leitura' | 'sem-login';
  janelas: JanelaCota[];
  motivo?: string;
  atualizadoEm?: string;
}
