import { MODELOS } from './roteador';
import { ComandoMontado, EventoStream, OpcoesComando, Provedor } from './tipos';

const REGEX_SESSAO = /^[A-Za-z0-9-]+$/;
const REGEX_COTA_ESGOTADA = /rate[\s_-]?limit|quota|usage[\s_-]?limit|limit\s+reached|hit\s+your\s[^.]*limit|429|exhausted/i;
export const MOTIVO_LIMITE_CLAUDE = 'Limite de uso atingido nesta conta do Claude.';

export function montarComando(opcoes: OpcoesComando): ComandoMontado {
  const modeloValido = MODELOS.find(
    (item) => item.id === opcoes.modelo && item.provedor === opcoes.provedor
  );
  if (!modeloValido) {
    throw new Error(`Modelo não permitido para ${opcoes.provedor}: ${opcoes.modelo}`);
  }

  const sessao = typeof opcoes.sessao === 'string' ? opcoes.sessao.trim() : '';
  if (sessao.length > 0 && !REGEX_SESSAO.test(sessao)) {
    throw new Error('Identificador de sessão contém caracteres inválidos.');
  }

  const pasta = typeof opcoes.pasta === 'string' ? opcoes.pasta.trim() : '';
  if (pasta.length === 0) {
    throw new Error('Pasta de trabalho obrigatória.');
  }

  const podeEditar = Boolean(opcoes.podeEditar);
  const env: Record<string, string> = {};
  const removerEnv: string[] = [];

  if (opcoes.provedor === 'claude') {
    const args = [
      '-p',
      '--output-format',
      'stream-json',
      '--verbose',
      '--model',
      modeloValido.id,
      '--permission-mode',
      podeEditar ? 'acceptEdits' : 'plan',
    ];
    if (sessao.length > 0) {
      args.push('--resume', sessao);
    }
    const pastaDaConta = typeof opcoes.pastaDaConta === 'string' ? opcoes.pastaDaConta.trim() : '';
    if (pastaDaConta.length > 0) {
      env.CLAUDE_CONFIG_DIR = pastaDaConta;
    } else {
      removerEnv.push('CLAUDE_CONFIG_DIR');
    }
    return { programa: 'claude', args, env, removerEnv, cwd: pasta };
  }

  if (opcoes.provedor === 'antigravity') {
    const args = [
      '--output-format',
      'stream-json',
      '--model',
      modeloValido.id,
      '--mode',
      podeEditar ? 'accept-edits' : 'plan',
      '--add-dir',
      pasta,
    ];
    if (sessao.length > 0) {
      args.push('--conversation', sessao);
    }
    return { programa: 'agy', args, env, cwd: pasta };
  }

  if (sessao.length > 0) {
    return {
      programa: 'codex',
      args: [
        'exec',
        'resume',
        '--json',
        '-m',
        modeloValido.id,
        // `codex exec resume` não aceita -s: sem isto, a permissão viria da configuração global.
        '-c',
        `sandbox_mode=${podeEditar ? 'workspace-write' : 'read-only'}`,
        '--skip-git-repo-check',
        sessao,
        '-',
      ],
      env,
      cwd: pasta,
    };
  }

  return {
    programa: 'codex',
    args: [
      'exec',
      '--json',
      '-m',
      modeloValido.id,
      '-s',
      podeEditar ? 'workspace-write' : 'read-only',
      '-C',
      pasta,
      '--skip-git-repo-check',
      '-',
    ],
    env,
    cwd: pasta,
  };
}

/** O Antigravity só lista pasta pelo terminal, que o modo não interativo nega: a lista vai no pedido. */
export function prepararPedidoAntigravity(pedido: string, arquivos: readonly string[], podeEditar: boolean): string {
  return [
    'Nesta sessão o terminal está bloqueado: não use run_command. Use só as ferramentas de arquivo, não abra subagente e responda direto nesta conversa.',
    podeEditar
      ? ''
      : 'Esta sessão é só de leitura: não grave nenhum arquivo, nem plano. Se o pedido exigir gravar, diga que é preciso ligar "Pode editar arquivos".',
    `Arquivos do projeto:\n${arquivos.join('\n') || '(nenhum)'}`,
    `Pedido:\n${pedido}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function interpretarLinhaClaude(dado: Record<string, unknown>): EventoStream[] {
  const eventos: EventoStream[] = [];
  const tipo = dado.type;

  if (tipo === 'system' && typeof dado.session_id === 'string' && dado.session_id) {
    eventos.push({ tipo: 'sessao', id: dado.session_id });
    return eventos;
  }

  if (tipo === 'rate_limit_event') {
    const info = dado.rate_limit_info as { status?: unknown; resetsAt?: unknown } | undefined;
    if (info?.status === 'rejected') {
      eventos.push({
        tipo: 'cota-esgotada',
        motivo: MOTIVO_LIMITE_CLAUDE,
        renovaEm:
          typeof info.resetsAt === 'number' || typeof info.resetsAt === 'string'
            ? info.resetsAt
            : null,
      });
    }
    return eventos;
  }

  if (tipo === 'assistant') {
    if (dado.error === 'rate_limit') {
      eventos.push({
        tipo: 'cota-esgotada',
        motivo: MOTIVO_LIMITE_CLAUDE,
      });
    } else if (typeof dado.error === 'string' && dado.error.length > 0) {
      eventos.push({
        tipo: 'erro',
        mensagem:
          dado.error === 'authentication_failed'
            ? 'Conta sem login. Faça login no terminal e tente novamente.'
            : dado.error,
      });
    }
    // Com erro, o texto da mensagem é o aviso do programa, não uma resposta.
    if (dado.error) {
      return eventos;
    }

    const message = dado.message as { content?: Array<{ type?: unknown; text?: unknown }> } | undefined;
    if (Array.isArray(message?.content)) {
      for (const bloco of message.content) {
        if (bloco?.type === 'text' && typeof bloco.text === 'string' && bloco.text.length > 0) {
          eventos.push({ tipo: 'texto', texto: bloco.text });
        }
      }
    }
    return eventos;
  }

  if (tipo === 'result') {
    if (typeof dado.session_id === 'string' && dado.session_id) {
      eventos.push({ tipo: 'sessao', id: dado.session_id });
    }
    if (dado.is_error === true) {
      const msg = typeof dado.result === 'string' && dado.result ? dado.result : 'Erro ao executar o Claude.';
      if (REGEX_COTA_ESGOTADA.test(msg)) {
        eventos.push({ tipo: 'cota-esgotada', motivo: MOTIVO_LIMITE_CLAUDE });
      } else {
        eventos.push({ tipo: 'erro', mensagem: msg });
      }
    }
    eventos.push({ tipo: 'fim', sucesso: dado.is_error !== true });
    return eventos;
  }

  return eventos;
}

function interpretarLinhaAgy(dado: Record<string, unknown>): EventoStream[] {
  const eventos: EventoStream[] = [];
  const evento = dado.event;

  if (evento === 'init') {
    const id =
      typeof dado.conversation_id === 'string' && dado.conversation_id
        ? dado.conversation_id
        : '';
    if (id) {
      eventos.push({ tipo: 'sessao', id });
    }
    return eventos;
  }

  if (evento === 'step_update') {
    const passo = dado.step_update as
      | { conversation_id?: unknown; step_type?: unknown; text_delta?: unknown }
      | undefined;
    if (
      passo?.step_type === 'agent_response' &&
      typeof passo.text_delta === 'string' &&
      passo.text_delta.length > 0
    ) {
      eventos.push({ tipo: 'texto', texto: passo.text_delta });
    }
    return eventos;
  }

  if (evento === 'result') {
    const res = dado.result as
      | { conversation_id?: unknown; status?: unknown; error?: unknown; response?: unknown; denied_actions?: unknown }
      | undefined;
    if (typeof res?.conversation_id === 'string' && res.conversation_id) {
      eventos.push({ tipo: 'sessao', id: res.conversation_id });
    }
    const sucesso = res?.status === 'SUCCESS';
    if (!sucesso) {
      const msg =
        typeof res?.error === 'string' && res.error
          ? res.error
          : typeof res?.response === 'string' && res.response
            ? res.response
            : 'Erro ao executar o Antigravity.';
      if (REGEX_COTA_ESGOTADA.test(msg) || REGEX_COTA_ESGOTADA.test(String(res?.status ?? ''))) {
        eventos.push({ tipo: 'cota-esgotada', motivo: msg });
      } else {
        eventos.push({ tipo: 'erro', mensagem: msg });
      }
    } else if (!res?.response && Array.isArray(res?.denied_actions) && res.denied_actions.length > 0) {
      eventos.push({ tipo: 'erro', mensagem: 'O Gemini parou porque precisou de uma permissão bloqueada neste painel.' });
    }
    eventos.push({ tipo: 'fim', sucesso });
    return eventos;
  }

  return eventos;
}

function interpretarLinhaCodex(dado: Record<string, unknown>): EventoStream[] {
  const eventos: EventoStream[] = [];
  const tipo = dado.type;

  if (tipo === 'thread.started' && typeof dado.thread_id === 'string' && dado.thread_id) {
    eventos.push({ tipo: 'sessao', id: dado.thread_id });
    return eventos;
  }

  if (tipo === 'item.completed') {
    const item = dado.item as
      | { type?: unknown; text?: unknown; message?: unknown; severity?: unknown }
      | undefined;
    if (item?.type === 'agent_message' && typeof item.text === 'string' && item.text.length > 0) {
      eventos.push({ tipo: 'texto', texto: item.text });
      return eventos;
    }
    if (item?.type === 'error' && item.severity !== 'warning') {
      const msg = typeof item.message === 'string' && item.message ? item.message : 'Erro no Codex.';
      if (REGEX_COTA_ESGOTADA.test(msg)) {
        eventos.push({ tipo: 'cota-esgotada', motivo: msg });
      } else {
        eventos.push({ tipo: 'erro', mensagem: msg });
      }
    }
    return eventos;
  }

  if (tipo === 'turn.completed') {
    eventos.push({ tipo: 'fim', sucesso: true });
    return eventos;
  }

  if (tipo === 'turn.failed' || tipo === 'error') {
    const errObj = dado.error as { message?: unknown } | undefined;
    const msg =
      typeof errObj?.message === 'string' && errObj.message
        ? errObj.message
        : typeof dado.message === 'string' && dado.message
          ? dado.message
          : 'Erro ao executar o Codex.';
    if (REGEX_COTA_ESGOTADA.test(msg)) {
      eventos.push({ tipo: 'cota-esgotada', motivo: msg });
    } else {
      eventos.push({ tipo: 'erro', mensagem: msg });
    }
    if (tipo === 'turn.failed') {
      eventos.push({ tipo: 'fim', sucesso: false });
    }
    return eventos;
  }

  return eventos;
}

export function interpretarLinha(provedor: Provedor, linha: string): EventoStream[] {
  if (typeof linha !== 'string' || linha.trim().length === 0) {
    return [];
  }

  let dado: unknown;
  try {
    dado = JSON.parse(linha.trim());
  } catch {
    return [];
  }

  if (!dado || typeof dado !== 'object' || Array.isArray(dado)) {
    return [];
  }

  const obj = dado as Record<string, unknown>;
  if (provedor === 'claude') {
    return interpretarLinhaClaude(obj);
  }
  if (provedor === 'antigravity') {
    return interpretarLinhaAgy(obj);
  }
  return interpretarLinhaCodex(obj);
}
