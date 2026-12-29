import { ChildProcess, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { lerCotaAgy, lerCotaClaude, lerCotaCodex } from './cota';
import { interpretarLinha, montarComando } from './provedores';
import {
  CartaoCota,
  ContaClaudeConfig,
  EventoStream,
  OpcoesComando,
} from './tipos';

const TIMEOUT_COTA_MS = 45_000;
const REGEX_SEM_LOGIN =
  /not logged in|please log ?in|unauthorized|unauthenticated|authentication required|login required|faça login|não autenticado/i;

export interface ExecutavelResolvido {
  comando: string;
  argsPrefix: string[];
}

export function expandirTilde(caminho: string): string {
  const limpo = caminho.trim();
  if (!limpo) {
    return '';
  }
  if (limpo === '~') {
    return os.homedir();
  }
  if (limpo.startsWith('~/') || limpo.startsWith('~\\')) {
    return path.join(os.homedir(), limpo.slice(2));
  }
  return limpo;
}

function encontrarNoPath(nomes: readonly string[]): string | null {
  const rawPath = process.env.PATH || process.env.Path || '';
  const separador = process.platform === 'win32' ? ';' : ':';
  const pastas = rawPath
    .split(separador)
    .map((p) => p.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA;
    const localAppData = process.env.LOCALAPPDATA;
    if (appData) {
      pastas.push(path.join(appData, 'npm'));
    }
    if (localAppData) {
      pastas.push(path.join(localAppData, 'agy', 'bin'));
    }
  }

  for (const pasta of pastas) {
    for (const nome of nomes) {
      const candidato = path.join(pasta, nome);
      try {
        if (fs.existsSync(candidato) && fs.statSync(candidato).isFile()) {
          return candidato;
        }
      } catch {
        continue;
      }
    }
  }
  return null;
}

function resolverNodeWindows(pastaBase: string): string | null {
  const local = path.join(pastaBase, 'node.exe');
  if (fs.existsSync(local)) {
    return local;
  }
  return encontrarNoPath(['node.exe']);
}

function resolverCmdShim(caminhoCmd: string): ExecutavelResolvido | null {
  let conteudo = '';
  try {
    conteudo = fs.readFileSync(caminhoCmd, 'utf8');
  } catch {
    return null;
  }

  const pastaBase = path.dirname(caminhoCmd);

  const matchExe = conteudo.match(/"%(?:~)?dp0%\\([^"]+\.exe)"/i);
  if (matchExe?.[1]) {
    const destino = path.resolve(pastaBase, matchExe[1]);
    if (fs.existsSync(destino)) {
      return { comando: destino, argsPrefix: [] };
    }
  }

  const matchJs = conteudo.match(/"%(?:~)?dp0%\\([^"]+\.(?:c|m)?js)"/i);
  if (matchJs?.[1]) {
    const script = path.resolve(pastaBase, matchJs[1]);
    const node = resolverNodeWindows(pastaBase);
    if (fs.existsSync(script) && node) {
      return { comando: node, argsPrefix: [script] };
    }
  }

  return null;
}

export function resolverExecutavel(programa: string): ExecutavelResolvido | null {
  if (process.platform === 'win32') {
    const exe = encontrarNoPath([`${programa}.exe`, `${programa}.com`]);
    if (exe) {
      return { comando: exe, argsPrefix: [] };
    }
    const cmd = encontrarNoPath([`${programa}.cmd`]);
    if (cmd) {
      return resolverCmdShim(cmd);
    }
    return null;
  }

  const bin = encontrarNoPath([programa]);
  return bin ? { comando: bin, argsPrefix: [] } : null;
}

function prepararFluxos(child: ChildProcess): void {
  // Decodificar por fluxo evita partir um acento ao meio entre dois trechos.
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  // Se o programa sai antes de ler o pedido, o EPIPE não pode derrubar o VS Code.
  child.stdin?.on('error', () => undefined);
}

function encerrarArvore(child: ChildProcess): void {
  const pid = child.pid;
  if (!pid) {
    return;
  }

  if (process.platform === 'win32') {
    try {
      const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        shell: false,
        stdio: 'ignore',
      });
      killer.on('error', () => child.kill());
      killer.unref();
    } catch {
      try {
        child.kill();
      } catch {
        // Processo já encerrado.
      }
    }
    return;
  }

  try {
    child.kill('SIGTERM');
  } catch {
    // Processo já encerrado.
  }
}

function acharRolloutCodexMaisRecente(raizSessoes: string): string | null {
  if (!fs.existsSync(raizSessoes)) {
    return null;
  }

  let maisRecente: { caminho: string; mtimeMs: number } | null = null;
  const pilha = [raizSessoes];

  while (pilha.length > 0) {
    const atual = pilha.pop();
    if (!atual) {
      continue;
    }
    let entradas: fs.Dirent[];
    try {
      entradas = fs.readdirSync(atual, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entrada of entradas) {
      const completo = path.join(atual, entrada.name);
      if (entrada.isDirectory()) {
        pilha.push(completo);
      } else if (entrada.isFile() && /^rollout.*\.jsonl$/i.test(entrada.name)) {
        try {
          const stat = fs.statSync(completo);
          if (!maisRecente || stat.mtimeMs > maisRecente.mtimeMs) {
            maisRecente = { caminho: completo, mtimeMs: stat.mtimeMs };
          }
        } catch {
          continue;
        }
      }
    }
  }

  return maisRecente?.caminho ?? null;
}

export class GerenciadorProcessos {
  private chatAtivo: ChildProcess | null = null;
  private processosCota = new Set<ChildProcess>();

  private rodarCaptura(
    programa: string,
    args: string[],
    opcoes: {
      env: NodeJS.ProcessEnv;
      stdin?: string;
      timeoutMs?: number;
    }
  ): Promise<{ encontrado: boolean; codigo: number | null; stdout: string; stderr: string; expirou: boolean }> {
    const resolvido = resolverExecutavel(programa);
    if (!resolvido) {
      return Promise.resolve({
        encontrado: false,
        codigo: null,
        stdout: '',
        stderr: '',
        expirou: false,
      });
    }

    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let expirou = false;
      let finalizado = false;

      const child = spawn(resolvido.comando, [...resolvido.argsPrefix, ...args], {
        env: opcoes.env,
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      this.processosCota.add(child);

      const concluir = (codigo: number | null) => {
        if (finalizado) {
          return;
        }
        finalizado = true;
        clearTimeout(timer);
        this.processosCota.delete(child);
        resolve({ encontrado: true, codigo, stdout, stderr, expirou });
      };

      const timer = setTimeout(() => {
        expirou = true;
        encerrarArvore(child);
        concluir(null);
      }, opcoes.timeoutMs ?? TIMEOUT_COTA_MS);

      prepararFluxos(child);
      child.stdout?.on('data', (trecho: string) => {
        stdout += trecho;
      });

      child.stderr?.on('data', (trecho: string) => {
        stderr += trecho;
      });

      child.on('error', (erro) => {
        stderr += erro.message;
        concluir(null);
      });

      child.on('close', (codigo) => {
        concluir(codigo);
      });

      if (typeof opcoes.stdin === 'string') {
        child.stdin?.write(opcoes.stdin, 'utf8');
      }
      child.stdin?.end();
    });
  }

  async lerCotaContaClaude(conta: ContaClaudeConfig): Promise<CartaoCota> {
    const base: CartaoCota = {
      id: `claude-${conta.id}`,
      provedor: 'claude',
      conta: conta.id,
      rotulo: `Claude ${conta.rotulo}`,
      status: 'sem-leitura',
      janelas: [],
      atualizadoEm: new Date().toISOString(),
    };

    const env: NodeJS.ProcessEnv = { ...process.env };
    const pastaResolvida = expandirTilde(conta.pasta || '');
    if (pastaResolvida) {
      env.CLAUDE_CONFIG_DIR = pastaResolvida;
    } else {
      delete env.CLAUDE_CONFIG_DIR;
    }

    const [res, login] = await Promise.all([
      this.rodarCaptura(
        'claude',
        ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence'],
        { env, stdin: '/usage\n', timeoutMs: TIMEOUT_COTA_MS }
      ),
      this.rodarCaptura('claude', ['auth', 'status'], { env }),
    ]);
    try {
      const { email, loggedIn } = JSON.parse(login.stdout) as { email?: string; loggedIn?: boolean };
      if (loggedIn === false) {
        return { ...base, status: 'sem-login', motivo: 'Conta sem login no Claude.' };
      }
      base.email = email;
    } catch {
      // Sem o e-mail, o cartão mostra só o rótulo.
    }

    if (!res.encontrado) {
      return { ...base, status: 'sem-leitura', motivo: 'programa não encontrado' };
    }
    if (res.expirou) {
      return { ...base, status: 'sem-leitura', motivo: 'Tempo limite de 45 s ao ler a cota.' };
    }

    const cota = lerCotaClaude(res.stdout);
    if (cota.estado === 'ok') {
      return { ...base, status: 'ok', janelas: cota.janelas };
    }
    const saidaCompleta = `${res.stdout}\n${res.stderr}`;
    if (REGEX_SEM_LOGIN.test(saidaCompleta)) {
      return { ...base, status: 'sem-login', motivo: 'Conta sem login no Claude.' };
    }
    return { ...base, status: 'sem-leitura', motivo: cota.motivo ?? 'Não foi possível ler a cota.' };
  }

  async lerCotaAntigravity(): Promise<CartaoCota> {
    const base: CartaoCota = {
      id: 'antigravity',
      provedor: 'antigravity',
      rotulo: 'Antigravity',
      status: 'sem-leitura',
      janelas: [],
      atualizadoEm: new Date().toISOString(),
    };

    const res = await this.rodarCaptura('agy', ['usage', '--output-format', 'json'], {
      env: { ...process.env },
      timeoutMs: TIMEOUT_COTA_MS,
    });

    if (!res.encontrado) {
      return { ...base, status: 'sem-leitura', motivo: 'programa não encontrado' };
    }
    if (res.expirou) {
      return { ...base, status: 'sem-leitura', motivo: 'Tempo limite de 45 s ao ler a cota.' };
    }

    const cota = lerCotaAgy(res.stdout);
    if (cota.estado === 'ok') {
      return { ...base, status: 'ok', janelas: cota.janelas };
    }
    const saidaCompleta = `${res.stdout}\n${res.stderr}`;
    if (REGEX_SEM_LOGIN.test(saidaCompleta)) {
      return { ...base, status: 'sem-login', motivo: 'Conta sem login no Antigravity.' };
    }
    return { ...base, status: 'sem-leitura', motivo: cota.motivo ?? 'Não foi possível ler a cota.' };
  }

  async lerCotaCodexLocal(): Promise<CartaoCota> {
    const base: CartaoCota = {
      id: 'codex',
      provedor: 'codex',
      rotulo: 'Codex',
      status: 'sem-leitura',
      janelas: [],
      atualizadoEm: new Date().toISOString(),
    };

    const resolvido = resolverExecutavel('codex');
    const pastaSessoes = path.join(os.homedir(), '.codex', 'sessions');
    const arquivo = acharRolloutCodexMaisRecente(pastaSessoes);

    if (!arquivo) {
      if (!resolvido) {
        return { ...base, status: 'sem-leitura', motivo: 'programa não encontrado' };
      }
      return {
        ...base,
        status: 'sem-leitura',
        motivo: 'Nenhuma sessão local do Codex encontrada ainda.',
      };
    }

    try {
      const conteudo = fs.readFileSync(arquivo, 'utf8');
      const cota = lerCotaCodex(conteudo, Date.now());
      if (cota.estado === 'ok') {
        return { ...base, status: 'ok', janelas: cota.janelas };
      }
      return { ...base, status: 'sem-leitura', motivo: cota.motivo ?? 'Sem leitura recente do Codex.' };
    } catch {
      return { ...base, status: 'sem-leitura', motivo: 'Não foi possível ler o registro local do Codex.' };
    }
  }

  executarChat(
    opcoes: OpcoesComando,
    pedido: string,
    callbacks: {
      aoEvento: (evento: EventoStream) => void;
      aoEncerrar: (codigo: number | null, interrompido: boolean) => void;
      aoErroPrograma: (mensagem: string) => void;
    }
  ): boolean {
    this.pararChat();

    const comandoMontado = montarComando({
      ...opcoes,
      pastaDaConta: opcoes.pastaDaConta ? expandirTilde(opcoes.pastaDaConta) : undefined,
    });

    const resolvido = resolverExecutavel(comandoMontado.programa);
    if (!resolvido) {
      callbacks.aoErroPrograma('programa não encontrado');
      return false;
    }

    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const chave of comandoMontado.removerEnv ?? []) {
      delete env[chave];
    }
    for (const [chave, valor] of Object.entries(comandoMontado.env)) {
      env[chave] = valor;
    }

    const child = spawn(resolvido.comando, [...resolvido.argsPrefix, ...comandoMontado.args], {
      cwd: comandoMontado.cwd,
      env,
      windowsHide: true,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.chatAtivo = child;
    let bufferStdout = '';
    let bufferStderr = '';
    let interrompido = false;
    let falhaExplicada = false;
    const processarLinha = (linha: string) => {
      for (const ev of interpretarLinha(opcoes.provedor, linha)) {
        falhaExplicada ||= ev.tipo === 'erro' || ev.tipo === 'cota-esgotada';
        callbacks.aoEvento(ev);
      }
    };

    const marcarInterrompido = () => {
      interrompido = true;
    };
    child.once('hub-stop', marcarInterrompido);

    prepararFluxos(child);
    child.stdout?.on('data', (trecho: string) => {
      bufferStdout += trecho;
      const linhas = bufferStdout.split(/\r?\n/);
      bufferStdout = linhas.pop() ?? '';
      linhas.forEach(processarLinha);
    });

    child.stderr?.on('data', (trecho: string) => {
      bufferStderr += trecho;
    });

    child.on('error', (erro) => {
      if (this.chatAtivo === child) {
        this.chatAtivo = null;
      }
      callbacks.aoErroPrograma(`Falha ao iniciar o programa: ${erro.message}`);
    });

    child.on('close', (codigo) => {
      if (bufferStdout.trim()) {
        processarLinha(bufferStdout);
      }
      if (this.chatAtivo === child) {
        this.chatAtivo = null;
      }
      // O stderr também traz avisos inofensivos: só vira erro quando nada mais explicou a falha.
      if (!interrompido && !falhaExplicada && codigo !== 0 && bufferStderr.trim()) {
        const textoErr = bufferStderr.trim().slice(0, 320);
        if (REGEX_SEM_LOGIN.test(textoErr)) {
          callbacks.aoEvento({ tipo: 'erro', mensagem: 'Conta sem login. Faça login no terminal e tente novamente.' });
        } else {
          callbacks.aoEvento({ tipo: 'erro', mensagem: textoErr });
        }
      }
      callbacks.aoEncerrar(codigo, interrompido);
    });

    child.stdin?.write(pedido, 'utf8');
    if (!pedido.endsWith('\n')) {
      child.stdin?.write('\n', 'utf8');
    }
    child.stdin?.end();
    return true;
  }

  pararChat(): void {
    if (!this.chatAtivo) {
      return;
    }
    const alvo = this.chatAtivo;
    this.chatAtivo = null;
    alvo.emit('hub-stop');
    encerrarArvore(alvo);
  }

  encerrarTudo(): void {
    this.pararChat();
    for (const proc of Array.from(this.processosCota)) {
      encerrarArvore(proc);
    }
    this.processosCota.clear();
  }
}
