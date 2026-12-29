import { Cota, JanelaCota } from './tipos';

function semLeitura(motivo: string): Cota {
  return { estado: 'sem-leitura', janelas: [], motivo };
}

function numeroValido(valor: unknown, minimo: number, maximo: number): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) {
    return null;
  }
  if (valor < minimo || valor > maximo) {
    return null;
  }
  return valor;
}

function textoIsoOuNulo(valor: unknown): string | null {
  if (typeof valor !== 'string') {
    return null;
  }
  const limpo = valor.trim();
  return limpo.length > 0 ? limpo : null;
}

function nomeJanelaClaude(kind: unknown, group: unknown): string {
  const chave = typeof kind === 'string' ? kind : '';
  if (chave === 'five_hour' || chave === 'session') {
    return 'Janela de 5h';
  }
  if (chave === 'seven_day' || chave === 'weekly_all') {
    return 'Janela semanal';
  }
  if (chave.length > 0) {
    return chave.replace(/_/g, ' ');
  }
  if (typeof group === 'string' && group.trim().length > 0) {
    return group.trim();
  }
  return 'Cota';
}

function nomeJanelaCodex(windowMinutes: unknown, fallback: string): string {
  if (typeof windowMinutes === 'number' && Number.isFinite(windowMinutes) && windowMinutes > 0) {
    if (windowMinutes === 300) {
      return 'Janela de 5h';
    }
    if (windowMinutes === 10080) {
      return 'Janela semanal';
    }
    if (windowMinutes >= 1440 && windowMinutes % 1440 === 0) {
      return `Janela de ${windowMinutes / 1440}d`;
    }
    if (windowMinutes >= 60 && windowMinutes % 60 === 0) {
      return `Janela de ${windowMinutes / 60}h`;
    }
    return `Janela de ${Math.round(windowMinutes)} min`;
  }
  return fallback;
}

function normalizarResetMs(valor: unknown): { ms: number | null; iso: string | null } {
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) {
    const ms = valor < 1e12 ? valor * 1000 : valor;
    return { ms, iso: new Date(ms).toISOString() };
  }
  if (typeof valor === 'string' && valor.trim().length > 0) {
    const ms = Date.parse(valor.trim());
    if (Number.isFinite(ms)) {
      return { ms, iso: new Date(ms).toISOString() };
    }
  }
  return { ms: null, iso: null };
}

export function lerCotaClaude(texto: string): Cota {
  if (typeof texto !== 'string' || texto.trim().length === 0) {
    return semLeitura('Sem resposta de uso do Claude.');
  }

  let limitesEncontrados: unknown[] | null = null;
  for (const linha of texto.split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa) {
      continue;
    }
    try {
      const dado = JSON.parse(limpa) as {
        usage_report?: { rate_limits?: { limits?: unknown[] } | null };
      };
      const limites = dado?.usage_report?.rate_limits?.limits;
      if (Array.isArray(limites)) {
        limitesEncontrados = limites;
      }
    } catch {
      continue;
    }
  }

  if (!limitesEncontrados || limitesEncontrados.length === 0) {
    return semLeitura('Relatório de cota do Claude não trouxe janelas válidas.');
  }

  const janelas: JanelaCota[] = [];
  for (const item of limitesEncontrados) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const limite = item as {
      kind?: unknown;
      group?: unknown;
      percent?: unknown;
      resets_at?: unknown;
    };
    const usado = numeroValido(limite.percent, 0, 100);
    if (usado === null) {
      continue;
    }
    janelas.push({
      nome: nomeJanelaClaude(limite.kind, limite.group),
      restante: Math.round(100 - usado),
      renovaEm: textoIsoOuNulo(limite.resets_at),
    });
  }

  if (janelas.length === 0) {
    return semLeitura('Nenhuma janela do Claude trouxe percentual numérico válido.');
  }

  return { estado: 'ok', janelas };
}

export function lerCotaAgy(texto: string): Cota {
  if (typeof texto !== 'string' || texto.trim().length === 0) {
    return semLeitura('Sem resposta do Antigravity.');
  }

  let dado: {
    status?: unknown;
    command?: {
      data?: {
        groups?: Array<{
          name?: unknown;
          buckets?: Array<{
            id?: unknown;
            window?: unknown;
            remaining_fraction?: unknown;
            reset_time?: unknown;
          }>;
        }>;
      };
    };
  };

  try {
    dado = JSON.parse(texto.trim());
  } catch {
    return semLeitura('Saída do Antigravity não está em formato JSON válido.');
  }

  if (dado?.status !== 'SUCCESS') {
    return semLeitura('Antigravity retornou erro ao consultar a cota.');
  }

  const grupos = dado?.command?.data?.groups;
  if (!Array.isArray(grupos) || grupos.length === 0) {
    return semLeitura('Nenhum grupo de cota encontrado no Antigravity.');
  }

  const janelas: JanelaCota[] = [];
  for (const grupo of grupos) {
    const nomeGrupo = typeof grupo?.name === 'string' && grupo.name.trim() ? grupo.name.trim() : 'Antigravity';
    if (!Array.isArray(grupo?.buckets)) {
      continue;
    }
    for (const bucket of grupo.buckets) {
      const fracao = numeroValido(bucket?.remaining_fraction, 0, 1);
      if (fracao === null) {
        continue;
      }
      const janela =
        bucket.window === 'weekly'
          ? 'semanal'
          : typeof bucket.window === 'string' && bucket.window.trim()
            ? bucket.window.trim()
            : 'cota';
      janelas.push({
        nome: `${nomeGrupo} (${janela})`,
        restante: Math.round(fracao * 100),
        renovaEm: textoIsoOuNulo(bucket.reset_time),
      });
    }
  }

  if (janelas.length === 0) {
    return semLeitura('Nenhuma janela válida de cota encontrada no Antigravity.');
  }

  return { estado: 'ok', janelas };
}

export function lerCotaCodex(texto: string, agoraMs: number = Date.now()): Cota {
  if (typeof texto !== 'string' || texto.trim().length === 0) {
    return semLeitura('Nenhum registro local encontrado para o Codex.');
  }

  let ultimoRateLimits: {
    primary?: { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown };
    secondary?: { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown };
  } | null = null;

  for (const linha of texto.split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa) {
      continue;
    }
    try {
      const dado = JSON.parse(limpa) as {
        type?: unknown;
        payload?: {
          type?: unknown;
          rate_limits?: {
            primary?: { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown };
            secondary?: { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown };
          };
        };
      };
      if (dado?.type === 'event_msg' && dado?.payload?.type === 'token_count' && dado?.payload?.rate_limits) {
        ultimoRateLimits = dado.payload.rate_limits;
      }
    } catch {
      continue;
    }
  }

  if (!ultimoRateLimits) {
    return semLeitura('Registro local do Codex não contém leitura de cota.');
  }

  const candidatas: Array<{
    dados: { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown } | undefined;
    fallback: string;
  }> = [
    { dados: ultimoRateLimits.primary, fallback: 'Janela principal' },
    { dados: ultimoRateLimits.secondary, fallback: 'Janela secundária' },
  ];

  const janelas: JanelaCota[] = [];
  let encontrouVencida = false;

  for (const item of candidatas) {
    if (!item.dados) {
      continue;
    }
    const usado = numeroValido(item.dados.used_percent, 0, 100);
    if (usado === null) {
      continue;
    }
    const reset = normalizarResetMs(item.dados.resets_at);
    if (reset.ms !== null && reset.ms <= agoraMs) {
      encontrouVencida = true;
      continue;
    }
    janelas.push({
      nome: nomeJanelaCodex(item.dados.window_minutes, item.fallback),
      restante: Math.round(100 - usado),
      renovaEm: reset.iso,
    });
  }

  if (janelas.length === 0) {
    return semLeitura(
      encontrouVencida
        ? 'Registro local do Codex já venceu e precisa de nova sessão.'
        : 'Nenhuma janela válida encontrada no registro do Codex.'
    );
  }

  return { estado: 'ok', janelas };
}
