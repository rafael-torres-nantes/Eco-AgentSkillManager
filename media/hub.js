(() => {
  const vscode = typeof acquireVsCodeApi === 'function'
    ? acquireVsCodeApi()
    : { postMessage: () => {} };

  const estado = {
    modo: 'auto',
    podeEditar: false,
    emExecucao: false,
    modelos: [],
    contasClaude: [],
    cartoes: [],
    conversa: null,
    opcoesEsgotadas: [],
    respostaAtual: null,
  };

  const el = {
    listaCotas: document.getElementById('lista-cotas'),
    btnAtualizar: document.getElementById('btn-atualizar'),
    btnNova: document.getElementById('btn-nova-conversa'),
    navMissao: document.getElementById('nav-missao'),
    navChat: document.getElementById('nav-chat'),
    navAtualizar: document.getElementById('nav-atualizar'),
    navNova: document.getElementById('nav-nova'),
    secaoMissao: document.getElementById('secao-missao'),
    secaoChat: document.getElementById('secao-chat'),
    abaAuto: document.getElementById('aba-auto'),
    abaEscolher: document.getElementById('aba-escolher'),
    painelModo: document.getElementById('painel-modo'),
    selectProvedor: document.getElementById('select-provedor'),
    selectConta: document.getElementById('select-conta'),
    wrapConta: document.getElementById('wrap-conta'),
    selectModelo: document.getElementById('select-modelo'),
    areaConversa: document.getElementById('area-conversa'),
    estadoVazio: document.getElementById('estado-vazio'),
    listaExemplos: document.getElementById('lista-exemplos'),
    listaMensagens: document.getElementById('lista-mensagens'),
    faixaEsgotada: document.getElementById('faixa-esgotada'),
    textoEsgotada: document.getElementById('texto-esgotada'),
    acoesEsgotada: document.getElementById('acoes-esgotada'),
    faixaErro: document.getElementById('faixa-erro'),
    formChat: document.getElementById('form-chat'),
    campoPedido: document.getElementById('campo-pedido'),
    chaveEditar: document.getElementById('chave-editar'),
    btnParar: document.getElementById('btn-parar'),
    btnEnviar: document.getElementById('btn-enviar'),
  };

  const ROTULOS_PROVEDOR = {
    claude: 'Claude',
    antigravity: 'Antigravity',
    codex: 'Codex',
  };

  function limpar(no) {
    while (no.firstChild) {
      no.removeChild(no.firstChild);
    }
  }

  function formatarRenovacao(iso) {
    if (!iso) {
      return 'Sem horário previsto';
    }
    const data = new Date(iso);
    if (Number.isNaN(data.getTime())) {
      return 'Sem horário previsto';
    }
    const agora = new Date();
    const mesmoDia =
      data.getFullYear() === agora.getFullYear() &&
      data.getMonth() === agora.getMonth() &&
      data.getDate() === agora.getDate();

    if (mesmoDia) {
      const hora = new Intl.DateTimeFormat('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(data);
      return `Renova às ${hora}`;
    }

    const diaHora = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(data);
    return `Renova em ${diaHora}`;
  }

  function nomeDoModelo(id) {
    const item = estado.modelos.find((m) => m.id === id);
    return item ? item.rotulo : id || '';
  }

  function preencherCorpoTexto(container, texto) {
    limpar(container);
    const partes = String(texto || '').split('```');
    for (let i = 0; i < partes.length; i += 1) {
      const trecho = partes[i];
      if (!trecho) {
        continue;
      }
      if (i % 2 === 1) {
        const pre = document.createElement('pre');
        pre.className = 'bloco-codigo';
        const code = document.createElement('code');
        const semLinguagem = trecho.replace(/^[A-Za-z0-9_-]+\r?\n/, '');
        code.textContent = semLinguagem.trimEnd();
        pre.appendChild(code);
        container.appendChild(pre);
      } else {
        const limpo = trecho.trim();
        if (!limpo) {
          continue;
        }
        const p = document.createElement('p');
        p.className = 'mensagem-paragrafo';
        p.textContent = limpo;
        container.appendChild(p);
      }
    }
  }

  function renderizarCartoes() {
    limpar(el.listaCotas);
    for (const cartao of estado.cartoes) {
      const art = document.createElement('article');
      art.className = 'cartao-cota';

      const topo = document.createElement('div');
      topo.className = 'cartao-topo';

      const h3 = document.createElement('h3');
      h3.className = 'cartao-titulo';
      h3.textContent = cartao.rotulo;

      const status = document.createElement('span');
      status.className = 'status-cartao';
      const temBaixa =
        cartao.status === 'ok' &&
        Array.isArray(cartao.janelas) &&
        cartao.janelas.some((j) => typeof j.restante === 'number' && j.restante < 20);

      if (cartao.status === 'carregando') {
        status.textContent = 'carregando';
      } else if (cartao.status === 'ok') {
        status.textContent = temBaixa ? 'cota baixa' : 'disponível';
        status.classList.add(temBaixa ? 'status-alerta' : 'status-ok');
      } else if (cartao.status === 'sem-login') {
        status.textContent = 'sem login';
        status.classList.add('status-alerta');
      } else {
        status.textContent = 'sem leitura';
      }

      topo.appendChild(h3);
      topo.appendChild(status);
      art.appendChild(topo);

      if (cartao.email) {
        const email = document.createElement('p');
        email.className = 'motivo-cartao';
        email.textContent = cartao.email;
        art.appendChild(email);
      }

      if (cartao.status === 'carregando') {
        const s1 = document.createElement('div');
        s1.className = 'esqueleto-linha';
        const s2 = document.createElement('div');
        s2.className = 'esqueleto-linha esqueleto-curta';
        const txt = document.createElement('p');
        txt.className = 'motivo-cartao';
        txt.textContent = 'Lendo cota...';
        art.appendChild(s1);
        art.appendChild(s2);
        art.appendChild(txt);
      } else if (cartao.status === 'ok' && Array.isArray(cartao.janelas) && cartao.janelas.length > 0) {
        const lista = document.createElement('div');
        lista.className = 'janelas-lista';

        for (const janela of cartao.janelas) {
          const item = document.createElement('div');
          item.className = 'janela-item';
          const baixo = janela.restante < 20;

          const linha = document.createElement('div');
          linha.className = 'janela-linha';

          const nome = document.createElement('span');
          nome.className = 'janela-nome';
          nome.textContent = janela.nome;

          const valor = document.createElement('span');
          valor.className = baixo ? 'janela-valor baixo' : 'janela-valor';
          valor.textContent = `${janela.restante}%`;

          linha.appendChild(nome);
          linha.appendChild(valor);

          const trilho = document.createElement('div');
          trilho.className = 'trilho-barra';
          trilho.setAttribute('role', 'progressbar');
          trilho.setAttribute('aria-label', `${cartao.rotulo} - ${janela.nome}`);
          trilho.setAttribute('aria-valuemin', '0');
          trilho.setAttribute('aria-valuemax', '100');
          trilho.setAttribute('aria-valuenow', String(janela.restante));

          const barra = document.createElement('div');
          barra.className = baixo ? 'preenchimento-barra baixo' : 'preenchimento-barra';
          barra.style.width = `${Math.max(0, Math.min(100, janela.restante))}%`;
          trilho.appendChild(barra);

          const meta = document.createElement('div');
          meta.className = 'janela-meta';

          const renova = document.createElement('span');
          renova.textContent = formatarRenovacao(janela.renovaEm);
          meta.appendChild(renova);

          if (baixo) {
            const aviso = document.createElement('span');
            aviso.className = 'rotulo-baixo';
            aviso.textContent = 'Cota baixa';
            meta.appendChild(aviso);
          }

          item.appendChild(linha);
          item.appendChild(trilho);
          item.appendChild(meta);
          lista.appendChild(item);
        }

        art.appendChild(lista);
      } else {
        const motivo = document.createElement('p');
        motivo.className = 'motivo-cartao';
        motivo.textContent =
          cartao.motivo ||
          (cartao.status === 'sem-login'
            ? 'Faça login nesta conta para acompanhar a cota.'
            : 'Sem leitura disponível no momento.');
        art.appendChild(motivo);
      }

      el.listaCotas.appendChild(art);
    }
  }

  function preencherSeletores() {
    const provedores = ['claude', 'antigravity', 'codex'];
    const atualProvedor = el.selectProvedor.value || 'claude';
    limpar(el.selectProvedor);
    for (const p of provedores) {
      const opt = document.createElement('option');
      opt.value = p;
      opt.textContent = ROTULOS_PROVEDOR[p];
      el.selectProvedor.appendChild(opt);
    }
    el.selectProvedor.value = provedores.includes(atualProvedor) ? atualProvedor : 'claude';

    const atualConta = el.selectConta.value;
    limpar(el.selectConta);
    for (const conta of estado.contasClaude) {
      const opt = document.createElement('option');
      opt.value = conta.id;
      opt.textContent = conta.rotulo;
      el.selectConta.appendChild(opt);
    }
    if (atualConta && estado.contasClaude.some((c) => c.id === atualConta)) {
      el.selectConta.value = atualConta;
    }

    atualizarModelosDoProvedor();
  }

  function atualizarModelosDoProvedor() {
    const provedor = el.selectProvedor.value || 'claude';
    el.wrapConta.hidden = provedor !== 'claude';

    const modelosFiltrados = estado.modelos.filter((m) => m.provedor === provedor);
    const modeloAtual = el.selectModelo.value;
    limpar(el.selectModelo);
    for (const m of modelosFiltrados) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.rotulo;
      el.selectModelo.appendChild(opt);
    }
    if (modeloAtual && modelosFiltrados.some((m) => m.id === modeloAtual)) {
      el.selectModelo.value = modeloAtual;
    }
  }

  function definirModo(novoModo) {
    estado.modo = novoModo === 'escolher' ? 'escolher' : 'auto';
    const isAuto = estado.modo === 'auto';
    el.abaAuto.setAttribute('aria-selected', String(isAuto));
    el.abaEscolher.setAttribute('aria-selected', String(!isAuto));
    el.painelModo.hidden = isAuto;
  }

  function criarElementoMensagem(msg) {
    const li = document.createElement('li');
    li.className = msg.de === 'voce' ? 'mensagem mensagem-voce' : 'mensagem mensagem-agente';

    const cabecalho = document.createElement('div');
    cabecalho.className = 'mensagem-cabecalho';

    const autor = document.createElement('span');
    autor.className = 'mensagem-autor';
    autor.textContent = msg.de === 'voce' ? 'Você' : 'Agente';
    cabecalho.appendChild(autor);

    if (msg.modelo) {
      const modeloSpan = document.createElement('span');
      modeloSpan.className = 'mensagem-modelo';
      modeloSpan.textContent = nomeDoModelo(msg.modelo);
      cabecalho.appendChild(modeloSpan);
    }

    li.appendChild(cabecalho);

    if (msg.motivo) {
      const motivo = document.createElement('p');
      motivo.className = 'mensagem-motivo';
      motivo.textContent = msg.motivo;
      li.appendChild(motivo);
    }

    const corpo = document.createElement('div');
    corpo.className = 'mensagem-corpo';
    preencherCorpoTexto(corpo, msg.texto);
    li.appendChild(corpo);

    return { li, corpo };
  }

  function renderizarMensagens() {
    limpar(el.listaMensagens);
    const mensagens = estado.conversa?.mensagens || [];
    const temMensagens = mensagens.length > 0 || Boolean(estado.respostaAtual);
    el.estadoVazio.hidden = temMensagens;

    for (const msg of mensagens) {
      const { li } = criarElementoMensagem(msg);
      el.listaMensagens.appendChild(li);
    }

    if (estado.respostaAtual) {
      const { li, corpo } = criarElementoMensagem({
        de: 'agente',
        texto: estado.respostaAtual.texto || 'Aguardando resposta...',
        modelo: estado.respostaAtual.modelo,
        motivo: estado.respostaAtual.motivo,
      });
      estado.respostaAtual.corpoEl = corpo;
      el.listaMensagens.appendChild(li);
    }

    el.areaConversa.scrollTop = el.areaConversa.scrollHeight;
  }

  function renderizarEsgotada(motivo) {
    limpar(el.acoesEsgotada);
    if (!estado.opcoesEsgotadas || estado.opcoesEsgotadas.length === 0) {
      el.faixaEsgotada.hidden = true;
      return;
    }

    el.textoEsgotada.textContent = motivo || 'Cota esgotada nesta conta. Escolha como continuar:';
    for (const opcao of estado.opcoesEsgotadas) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'botao-opcao';
      btn.textContent = opcao.rotulo;
      btn.addEventListener('click', () => {
        mostrarErro('');
        vscode.postMessage({
          tipo: 'continuar-em',
          provedor: opcao.provedor,
          conta: opcao.conta,
          mesmaConversa: opcao.mesmaConversa,
        });
      });
      el.acoesEsgotada.appendChild(btn);
    }
    el.faixaEsgotada.hidden = false;
  }

  function mostrarErro(mensagem) {
    if (!mensagem) {
      el.faixaErro.hidden = true;
      el.faixaErro.textContent = '';
      return;
    }
    el.faixaErro.textContent = mensagem;
    el.faixaErro.hidden = false;
  }

  function atualizarBotoesExecucao() {
    el.btnParar.disabled = !estado.emExecucao;
    el.btnEnviar.disabled = estado.emExecucao;
  }

  function enviarPedido() {
    if (estado.emExecucao) {
      return;
    }
    const texto = el.campoPedido.value.trim();
    if (!texto) {
      return;
    }

    mostrarErro('');
    estado.opcoesEsgotadas = [];
    renderizarEsgotada('');

    const payload = {
      tipo: 'enviar',
      texto,
      modo: estado.modo,
      podeEditar: estado.podeEditar,
    };
    if (estado.modo === 'escolher') {
      payload.provedor = el.selectProvedor.value;
      payload.modelo = el.selectModelo.value;
      if (payload.provedor === 'claude') {
        payload.conta = el.selectConta.value;
      }
    }

    estado.enviado = texto;
    vscode.postMessage(payload);
  }

  el.abaAuto.addEventListener('click', () => definirModo('auto'));
  el.abaEscolher.addEventListener('click', () => definirModo('escolher'));

  [el.abaAuto, el.abaEscolher].forEach((aba) => {
    aba.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const proximo = aba === el.abaAuto ? el.abaEscolher : el.abaAuto;
        definirModo(proximo === el.abaAuto ? 'auto' : 'escolher');
        proximo.focus();
      }
    });
  });

  el.selectProvedor.addEventListener('change', atualizarModelosDoProvedor);

  el.chaveEditar.addEventListener('click', () => {
    estado.podeEditar = !estado.podeEditar;
    el.chaveEditar.setAttribute('aria-checked', String(estado.podeEditar));
  });

  el.formChat.addEventListener('submit', (ev) => {
    ev.preventDefault();
    enviarPedido();
  });

  el.campoPedido.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      enviarPedido();
    }
  });

  el.btnParar.addEventListener('click', () => {
    vscode.postMessage({ tipo: 'parar' });
  });

  const pedirAtualizacao = () => {
    vscode.postMessage({ tipo: 'atualizar-cotas' });
  };
  el.btnAtualizar.addEventListener('click', pedirAtualizacao);
  el.navAtualizar.addEventListener('click', pedirAtualizacao);

  const pedirNovaConversa = () => {
    mostrarErro('');
    vscode.postMessage({ tipo: 'nova-conversa' });
  };
  el.btnNova.addEventListener('click', pedirNovaConversa);
  el.navNova.addEventListener('click', pedirNovaConversa);

  el.navMissao.addEventListener('click', () => {
    el.navMissao.classList.add('ativo');
    el.navChat.classList.remove('ativo');
    el.secaoMissao.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  el.navChat.addEventListener('click', () => {
    el.navChat.classList.add('ativo');
    el.navMissao.classList.remove('ativo');
    el.secaoChat.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.campoPedido.focus();
  });

  el.listaExemplos.addEventListener('click', (ev) => {
    const alvo = ev.target instanceof Element ? ev.target.closest('.botao-exemplo') : null;
    if (!alvo) {
      return;
    }
    const texto = alvo.getAttribute('data-exemplo') || alvo.textContent || '';
    el.campoPedido.value = texto.trim();
    el.campoPedido.focus();
  });

  window.addEventListener('message', (evento) => {
    const msg = evento.data;
    if (!msg || typeof msg !== 'object') {
      return;
    }

    if (msg.tipo === 'estado-inicial') {
      estado.modelos = Array.isArray(msg.modelos) ? msg.modelos : [];
      estado.contasClaude = Array.isArray(msg.contasClaude) ? msg.contasClaude : [];
      estado.cartoes = Array.isArray(msg.cartoes) ? msg.cartoes : [];
      estado.conversa = msg.conversa || null;
      estado.opcoesEsgotadas = Array.isArray(msg.opcoesEsgotadas) ? msg.opcoesEsgotadas : [];
      estado.emExecucao = Boolean(msg.emExecucao);
      preencherSeletores();
      renderizarCartoes();
      renderizarMensagens();
      renderizarEsgotada('');
      atualizarBotoesExecucao();
      return;
    }

    if (msg.tipo === 'cotas') {
      estado.cartoes = Array.isArray(msg.cartoes) ? msg.cartoes : [];
      renderizarCartoes();
      return;
    }

    if (msg.tipo === 'execucao-iniciada') {
      estado.conversa = msg.conversa || estado.conversa;
      estado.emExecucao = true;
      // Só limpa o campo quando o pedido foi aceito, para não perder o texto numa recusa.
      if (el.campoPedido.value.trim() === estado.enviado) {
        el.campoPedido.value = '';
      }
      estado.opcoesEsgotadas = [];
      estado.respostaAtual = {
        modelo: msg.modelo || '',
        motivo: msg.motivo || '',
        texto: '',
        corpoEl: null,
      };
      renderizarEsgotada('');
      renderizarMensagens();
      atualizarBotoesExecucao();
      return;
    }

    if (msg.tipo === 'stream-texto') {
      if (!estado.respostaAtual) {
        estado.respostaAtual = { modelo: '', motivo: '', texto: '', corpoEl: null };
        renderizarMensagens();
      }
      estado.respostaAtual.texto += String(msg.texto || '');
      if (estado.respostaAtual.corpoEl) {
        preencherCorpoTexto(estado.respostaAtual.corpoEl, estado.respostaAtual.texto);
      }
      el.areaConversa.scrollTop = el.areaConversa.scrollHeight;
      return;
    }

    if (msg.tipo === 'cota-esgotada') {
      estado.conversa = msg.conversa || estado.conversa;
      estado.opcoesEsgotadas = Array.isArray(msg.opcoes) ? msg.opcoes : [];
      renderizarEsgotada(msg.motivo || '');
      return;
    }

    if (msg.tipo === 'erro') {
      mostrarErro(String(msg.mensagem || 'Erro inesperado.'));
      return;
    }

    if (msg.tipo === 'execucao-finalizada') {
      estado.emExecucao = false;
      estado.conversa = msg.conversa || estado.conversa;
      estado.respostaAtual = null;
      renderizarMensagens();
      atualizarBotoesExecucao();
      return;
    }

    if (msg.tipo === 'conversa-limpa') {
      estado.conversa = null;
      estado.respostaAtual = null;
      estado.opcoesEsgotadas = [];
      estado.emExecucao = false;
      renderizarMensagens();
      renderizarEsgotada('');
      atualizarBotoesExecucao();
    }
  });

  vscode.postMessage({ tipo: 'pronto' });
})();
