import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  aoEsgotar,
  Conversas,
  escolherModelo,
  formatarHistoricoParaPrompt,
  MODELOS,
  MOTIVO_LIMITE_CLAUDE,
  prepararPedidoAntigravity,
} from './index';
import { GerenciadorProcessos } from './processos';
import {
  CartaoCota,
  ContaClaudeConfig,
  Conversa,
  DestinoConta,
  OpcaoEsgotamento,
  Provedor,
} from './tipos';

const CONTAS_CLAUDE_PADRAO: ContaClaudeConfig[] = [
  { id: 'dev', rotulo: 'Dev', pasta: '~/.claude-dev' },
  { id: 'rafael', rotulo: 'Rafael', pasta: '~/.claude-rafael' },
];

const PROVEDORES_VALIDOS = new Set<Provedor>(['claude', 'antigravity', 'codex']);

interface MensagemTela {
  tipo: string;
  texto?: unknown;
  modo?: unknown;
  provedor?: unknown;
  conta?: unknown;
  modelo?: unknown;
  podeEditar?: unknown;
  mesmaConversa?: unknown;
}

export class HubPanel {
  private static instancia: HubPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly context: vscode.ExtensionContext;
  private readonly processos = new GerenciadorProcessos();
  private readonly conversas: Conversas;
  private conversaAtual: Conversa | null = null;
  private cartoes: CartaoCota[] = [];
  private opcoesEsgotadas: OpcaoEsgotamento[] = [];
  private emExecucao = false;
  private execucaoAtual = 0;
  private descartado = false;
  private ultimoPodeEditar = false;
  private atualizandoCotas = false;

  public static abrir(context: vscode.ExtensionContext): void {
    const coluna = vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One;
    if (HubPanel.instancia) {
      HubPanel.instancia.panel.reveal(coluna);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'agentSkillManager.hub',
      'Painel de Agentes',
      coluna,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
      }
    );

    HubPanel.instancia = new HubPanel(panel, context);
  }

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext) {
    this.panel = panel;
    this.context = context;
    // Por projeto: a sessão do Claude só pode ser retomada na pasta em que nasceu.
    const pastaConversas = vscode.Uri.joinPath(context.storageUri ?? context.globalStorageUri, 'conversas').fsPath;
    this.conversas = new Conversas(pastaConversas);
    this.conversaAtual = this.conversas.listar()[0] ?? null;
    if (this.conversaAtual?.estado === 'esgotada') {
      this.opcoesEsgotadas = aoEsgotar(this.conversaAtual, this.destinosAtuais(), this.conversas).opcoes;
    }

    this.panel.webview.html = this.montarHtml();

    this.panel.webview.onDidReceiveMessage((bruta: unknown) => {
      this.tratarMensagem(bruta).catch((erro: unknown) => {
        this.enviar({ tipo: 'erro', mensagem: erro instanceof Error ? erro.message : String(erro) });
      });
    });
    context.subscriptions.push({ dispose: () => this.processos.encerrarTudo() });

    this.panel.onDidDispose(() => {
      this.descartado = true;
      this.processos.encerrarTudo();
      if (HubPanel.instancia === this) {
        HubPanel.instancia = undefined;
      }
    });
  }

  private obterContasClaude(): ContaClaudeConfig[] {
    const config = vscode.workspace.getConfiguration('agentSkillManager');
    const bruto = config.get<unknown>('contasClaude');
    if (!Array.isArray(bruto) || bruto.length === 0) {
      return CONTAS_CLAUDE_PADRAO;
    }
    const validas: ContaClaudeConfig[] = [];
    for (const item of bruto) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const c = item as { id?: unknown; rotulo?: unknown; pasta?: unknown };
      if (typeof c.id === 'string' && c.id.trim() && typeof c.rotulo === 'string' && c.rotulo.trim()) {
        validas.push({
          id: c.id.trim(),
          rotulo: c.rotulo.trim(),
          pasta: typeof c.pasta === 'string' ? c.pasta.trim() : '',
        });
      }
    }
    return validas.length > 0 ? validas : CONTAS_CLAUDE_PADRAO;
  }

  private pastaWorkspace(): string {
    const primeira = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!primeira) {
      throw new Error('Abra uma pasta no VS Code antes de conversar: é nela que o agente trabalha.');
    }
    return primeira;
  }

  private salvar(conversa: Conversa): void {
    try {
      this.conversas.salvar(conversa);
    } catch (erro) {
      this.enviar({ tipo: 'erro', mensagem: `Não consegui salvar a conversa: ${String(erro)}` });
    }
  }

  private montarHtml(): string {
    const htmlPath = path.join(this.context.extensionPath, 'media', 'hub.html');
    const raw = fs.readFileSync(htmlPath, 'utf8');
    const nonce = crypto.randomBytes(16).toString('base64');
    const webview = this.panel.webview;

    const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'hub.css'));
    const jsUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'hub.js'));
    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`,
      "font-src 'none'",
      "connect-src 'none'",
    ].join('; ');

    return raw
      .replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/i, `<meta http-equiv="Content-Security-Policy" content="${csp}">`)
      .replace(/href="\.\/hub\.css"/g, `href="${cssUri.toString()}"`)
      .replace(/<script([^>]*)src="\.\/hub\.js"/g, `<script$1nonce="${nonce}" src="${jsUri.toString()}"`);
  }

  private enviar(payload: Record<string, unknown>): void {
    if (!this.descartado) {
      void this.panel.webview.postMessage(payload);
    }
  }

  private destinosAtuais(): DestinoConta[] {
    const contas = this.obterContasClaude();
    const cartaoPorId = new Map(this.cartoes.map((c) => [c.id, c]));
    const destinos: DestinoConta[] = [];

    for (const conta of contas) {
      const card = cartaoPorId.get(`claude-${conta.id}`);
      destinos.push({
        provedor: 'claude',
        conta: conta.id,
        rotulo: conta.rotulo,
        logada: card ? card.status !== 'sem-login' : true,
      });
    }

    const agyCard = cartaoPorId.get('antigravity');
    destinos.push({
      provedor: 'antigravity',
      rotulo: 'Gemini',
      logada: agyCard ? agyCard.status !== 'sem-login' : true,
    });

    const codexCard = cartaoPorId.get('codex');
    destinos.push({
      provedor: 'codex',
      rotulo: 'Codex',
      logada: codexCard ? codexCard.status !== 'sem-login' : true,
    });

    return destinos;
  }

  /** Só as janelas da conta inteira contam, e uma leitura já renovada não vale mais. */
  private contaSemCota(conta: string): boolean {
    const janelas = this.cartoes.find((c) => c.id === `claude-${conta}`)?.janelas ?? [];
    return janelas.some(
      (j) =>
        (j.nome === 'Janela de 5h' || j.nome === 'Janela semanal') &&
        j.restante <= 0 &&
        j.renovaEm !== null &&
        Date.parse(j.renovaEm) > Date.now()
    );
  }

  private enviarEstadoInicial(): void {
    const contas = this.obterContasClaude().map((c) => ({ id: c.id, rotulo: c.rotulo }));
    this.enviar({
      tipo: 'estado-inicial',
      modelos: MODELOS,
      contasClaude: contas,
      cartoes: this.cartoes,
      conversa: this.conversaAtual,
      opcoesEsgotadas: this.opcoesEsgotadas,
      emExecucao: this.emExecucao,
    });
  }

  private async atualizarCotas(): Promise<void> {
    if (this.atualizandoCotas) {
      return;
    }
    this.atualizandoCotas = true;
    const contas = this.obterContasClaude();

    this.cartoes = [
      ...contas.map<CartaoCota>((conta) => ({
        id: `claude-${conta.id}`,
        provedor: 'claude',
        conta: conta.id,
        rotulo: `Claude ${conta.rotulo}`,
        status: 'carregando',
        janelas: [],
      })),
      { id: 'antigravity', provedor: 'antigravity', rotulo: 'Antigravity', status: 'carregando', janelas: [] },
      { id: 'codex', provedor: 'codex', rotulo: 'Codex', status: 'carregando', janelas: [] },
    ];
    this.enviar({ tipo: 'cotas', cartoes: this.cartoes });

    const atualizarUm = (cartao: CartaoCota) => {
      const idx = this.cartoes.findIndex((c) => c.id === cartao.id);
      if (idx >= 0) {
        this.cartoes[idx] = cartao;
      }
      this.enviar({ tipo: 'cotas', cartoes: this.cartoes });
    };

    try {
      await Promise.all([
        ...contas.map((conta) => this.processos.lerCotaContaClaude(conta).then(atualizarUm)),
        this.processos.lerCotaAntigravity().then(atualizarUm),
        this.processos.lerCotaCodexLocal().then(atualizarUm),
      ]);
    } finally {
      this.atualizandoCotas = false;
    }
  }

  private async iniciarExecucao(params: {
    provedor: Provedor;
    conta?: string;
    modelo: string;
    motivoAuto?: string;
    podeEditar: boolean;
    pedidoVisivel: string;
    promptParaProcesso: string;
    manterSessao: boolean;
    adicionarMensagemUsuario: boolean;
  }): Promise<void> {
    const pasta = this.pastaWorkspace();
    const contas = this.obterContasClaude();
    const contaUsada =
      params.provedor === 'claude'
        ? contas.find((c) => c.id === params.conta) ?? contas[0]
        : undefined;

    const precisaNovaConversa =
      !this.conversaAtual ||
      !params.manterSessao ||
      this.conversaAtual.provedor !== params.provedor;

    if (precisaNovaConversa) {
      this.conversaAtual = {
        id: `conv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        provedor: params.provedor,
        conta: contaUsada?.id,
        modelo: params.modelo,
        estado: 'ativa',
        mensagens: [...(this.conversaAtual?.mensagens ?? [])],
      };
    } else if (this.conversaAtual) {
      this.conversaAtual.conta = contaUsada?.id;
      this.conversaAtual.modelo = params.modelo;
      this.conversaAtual.estado = 'ativa';
    }

    const conversa = this.conversaAtual!;
    if (params.adicionarMensagemUsuario) {
      conversa.mensagens.push({
        de: 'voce',
        texto: params.pedidoVisivel,
        criadoEm: new Date().toISOString(),
      });
    }

    this.salvar(conversa);
    this.opcoesEsgotadas = [];
    this.ultimoPodeEditar = params.podeEditar;
    this.emExecucao = true;
    const execucao = ++this.execucaoAtual;
    const vigente = () => execucao === this.execucaoAtual;
    let resposta = '';

    this.enviar({
      tipo: 'execucao-iniciada',
      conversa,
      modelo: params.modelo,
      motivo: params.motivoAuto ?? '',
    });

    const esgotar = (motivo: string) => {
      const resultado = aoEsgotar(conversa, this.destinosAtuais(), this.conversas);
      conversa.estado = 'esgotada';
      if (!vigente()) {
        return;
      }
      this.opcoesEsgotadas = resultado.opcoes;
      this.enviar({ tipo: 'cota-esgotada', motivo, opcoes: resultado.opcoes, conversa: resultado.conversa });
    };

    // Só no Auto: em Escolher, o pedido segue mesmo que a leitura de cota esteja velha.
    if (params.motivoAuto && contaUsada && this.contaSemCota(contaUsada.id)) {
      esgotar(MOTIVO_LIMITE_CLAUDE);
      this.emExecucao = false;
      this.enviar({ tipo: 'execucao-finalizada', interrompido: false, conversa });
      return;
    }

    let pedido = params.promptParaProcesso;
    if (params.provedor === 'antigravity') {
      // shortcut: até 400 arquivos, aumentar se o Gemini deixar de achar arquivo em projeto grande.
      const arquivos = await vscode.workspace
        .findFiles('**/*', '**/{node_modules,.git,dist,out,.venv,venv,__pycache__}/**', 400)
        .then((uris) => uris.map((u) => vscode.workspace.asRelativePath(u)), () => []);
      if (!vigente()) {
        return;
      }
      pedido = prepararPedidoAntigravity(pedido, arquivos, params.podeEditar);
    }

    const iniciou = this.processos.executarChat(
      {
        provedor: params.provedor,
        modelo: params.modelo,
        pasta,
        pastaDaConta: contaUsada?.pasta,
        sessao: params.manterSessao ? conversa.sessao : undefined,
        podeEditar: params.podeEditar,
      },
      pedido,
      {
        aoEvento: (evento) => {
          if (evento.tipo === 'sessao') {
            conversa.sessao = evento.id;
            this.salvar(conversa);
            return;
          }
          if (evento.tipo === 'texto') {
            // O Antigravity manda pedaços da mesma frase; os outros mandam blocos completos.
            const separador = resposta && params.provedor !== 'antigravity' ? '\n\n' : '';
            resposta += separador + evento.texto;
            if (vigente()) {
              this.enviar({ tipo: 'stream-texto', texto: separador + evento.texto });
            }
            return;
          }
          if (evento.tipo === 'cota-esgotada') {
            esgotar(evento.motivo ?? 'Cota esgotada nesta conta.');
            return;
          }
          if (evento.tipo === 'erro' && vigente()) {
            this.enviar({ tipo: 'erro', mensagem: evento.mensagem });
          }
        },
        aoEncerrar: (_codigo, interrompido) => {
          const texto = [resposta.trim() && resposta, interrompido && 'Interrompido.'].filter(Boolean).join('\n\n');
          if (texto) {
            conversa.mensagens.push({
              de: 'agente',
              texto,
              modelo: params.modelo,
              motivo: params.motivoAuto,
              criadoEm: new Date().toISOString(),
            });
            this.salvar(conversa);
          }
          if (!vigente()) {
            return;
          }
          this.emExecucao = false;
          this.enviar({
            tipo: 'execucao-finalizada',
            interrompido,
            conversa,
          });
        },
        aoErroPrograma: (mensagem) => {
          if (!vigente()) {
            return;
          }
          this.emExecucao = false;
          this.enviar({ tipo: 'erro', mensagem });
          this.enviar({ tipo: 'execucao-finalizada', interrompido: false, conversa });
        },
      }
    );

    if (!iniciou) {
      this.emExecucao = false;
    }
  }

  private async tratarMensagem(bruta: unknown): Promise<void> {
    if (!bruta || typeof bruta !== 'object' || Array.isArray(bruta)) {
      return;
    }
    const msg = bruta as MensagemTela;
    if (typeof msg.tipo !== 'string') {
      return;
    }

    if (msg.tipo === 'pronto') {
      this.enviarEstadoInicial();
      await this.atualizarCotas();
      return;
    }

    if (msg.tipo === 'atualizar-cotas') {
      await this.atualizarCotas();
      return;
    }

    if (msg.tipo === 'parar') {
      this.processos.pararChat();
      return;
    }

    if (msg.tipo === 'nova-conversa') {
      this.execucaoAtual += 1;
      this.processos.pararChat();
      this.conversaAtual = null;
      this.opcoesEsgotadas = [];
      this.emExecucao = false;
      this.enviar({ tipo: 'conversa-limpa' });
      return;
    }

    if (msg.tipo === 'enviar') {
      if (this.emExecucao) {
        return;
      }
      const texto = typeof msg.texto === 'string' ? msg.texto.trim() : '';
      if (!texto || texto.length > 40_000) {
        return;
      }

      const modo = msg.modo === 'escolher' ? 'escolher' : 'auto';
      const podeEditar = msg.podeEditar === true;
      const contas = this.obterContasClaude();

      let provedor: Provedor;
      let modelo: string;
      let conta: string | undefined;
      let motivoAuto: string | undefined;

      if (modo === 'auto') {
        const escolha = escolherModelo(texto);
        provedor = escolha.provedor;
        modelo = escolha.modelo;
        motivoAuto = escolha.motivo;
        conta = provedor === 'claude' ? this.conversaAtual?.conta ?? contas[0]?.id : undefined;
      } else {
        if (typeof msg.provedor !== 'string' || !PROVEDORES_VALIDOS.has(msg.provedor as Provedor)) {
          this.enviar({ tipo: 'erro', mensagem: 'Provedor inválido.' });
          return;
        }
        provedor = msg.provedor as Provedor;
        const modeloEscolhido = MODELOS.find(
          (m) => m.id === msg.modelo && m.provedor === provedor
        );
        if (!modeloEscolhido) {
          this.enviar({ tipo: 'erro', mensagem: 'Modelo inválido para este provedor.' });
          return;
        }
        modelo = modeloEscolhido.id;
        if (provedor === 'claude') {
          const contaEscolhida = contas.find((c) => c.id === msg.conta) ?? contas[0];
          conta = contaEscolhida?.id;
        }
      }

      // As contas do Claude compartilham as sessões, então trocar de conta mantém a conversa.
      const mesmaSessao = Boolean(this.conversaAtual?.sessao) && this.conversaAtual?.provedor === provedor;

      await this.iniciarExecucao({
        provedor,
        conta,
        modelo,
        motivoAuto,
        podeEditar,
        pedidoVisivel: texto,
        promptParaProcesso:
          mesmaSessao || !this.conversaAtual ? texto : formatarHistoricoParaPrompt(this.conversaAtual, texto),
        manterSessao: mesmaSessao,
        adicionarMensagemUsuario: true,
      });
      return;
    }

    if (msg.tipo === 'continuar-em') {
      if (this.emExecucao || !this.conversaAtual) {
        return;
      }
      if (typeof msg.provedor !== 'string' || !PROVEDORES_VALIDOS.has(msg.provedor as Provedor)) {
        return;
      }
      const provedorDestino = msg.provedor as Provedor;
      const contaDestino = typeof msg.conta === 'string' ? msg.conta : undefined;
      const mesmaConversa =
        msg.mesmaConversa === true && provedorDestino === 'claude' && Boolean(this.conversaAtual.sessao);
      const modeloDestino =
        MODELOS.find((m) => m.id === this.conversaAtual?.modelo && m.provedor === provedorDestino)?.id ??
        MODELOS.find((m) => m.provedor === provedorDestino)?.id;

      if (!modeloDestino) {
        return;
      }

      const pedidoBase =
        this.conversaAtual.mensagens.filter((m) => m.de === 'voce').pop()?.texto ?? 'Continue de onde parou.';
      const promptFinal = mesmaConversa
        ? pedidoBase
        : formatarHistoricoParaPrompt(this.conversaAtual, pedidoBase);

      await this.iniciarExecucao({
        provedor: provedorDestino,
        conta: contaDestino,
        modelo: modeloDestino,
        podeEditar: this.ultimoPodeEditar,
        pedidoVisivel: pedidoBase,
        promptParaProcesso: promptFinal,
        manterSessao: mesmaConversa,
        adicionarMensagemUsuario: false,
      });
    }
  }
}
