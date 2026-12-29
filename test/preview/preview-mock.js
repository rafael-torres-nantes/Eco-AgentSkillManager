(() => {
  const modelos = [
    { id: 'claude-haiku-5-5', provedor: 'claude', rotulo: 'Claude Haiku 5.5' },
    { id: 'claude-sonnet-5-6', provedor: 'claude', rotulo: 'Claude Sonnet 5.6' },
    { id: 'claude-opus-5-6', provedor: 'claude', rotulo: 'Claude Opus 5.6' },
    { id: 'gemini-4-neon-high', provedor: 'antigravity', rotulo: 'Gemini 4 Neon' },
    { id: 'gemini-4-carbon-high', provedor: 'antigravity', rotulo: 'Gemini 4 Carbon' },
    { id: 'gemini-4-hydrogen-high', provedor: 'antigravity', rotulo: 'Gemini 4 Hydrogen' },
    { id: 'gpt-6.3-astra', provedor: 'codex', rotulo: 'GPT 6.3 Astra' },
  ];

  const contasClaude = [
    { id: 'dev', rotulo: 'Dev' },
    { id: 'rafael', rotulo: 'Rafael' },
  ];

  const agora = Date.now();
  const emDuasHoras = new Date(agora + 2 * 3600 * 1000).toISOString();
  const emQuatroDias = new Date(agora + 4 * 24 * 3600 * 1000).toISOString();

  const cartoesExemplo = [
    {
      id: 'claude-dev',
      provedor: 'claude',
      conta: 'dev',
      rotulo: 'Claude Dev',
      status: 'ok',
      janelas: [
        { nome: 'Janela de 5h', restante: 68, renovaEm: emDuasHoras },
        { nome: 'Janela semanal', restante: 14, renovaEm: emQuatroDias },
      ],
    },
    {
      id: 'claude-rafael',
      provedor: 'claude',
      conta: 'rafael',
      rotulo: 'Claude Rafael',
      status: 'carregando',
      janelas: [],
    },
    {
      id: 'antigravity',
      provedor: 'antigravity',
      rotulo: 'Antigravity',
      status: 'sem-leitura',
      janelas: [],
      motivo: 'Tempo limite de 45 s ao ler a cota.',
    },
    {
      id: 'codex',
      provedor: 'codex',
      rotulo: 'Codex',
      status: 'sem-login',
      janelas: [],
      motivo: 'Faça login no Codex CLI para ler a cota local.',
    },
  ];

  let conversa = null;
  let timer = null;

  function despachar(data) {
    window.dispatchEvent(new MessageEvent('message', { data }));
  }

  window.acquireVsCodeApi = () => ({
    postMessage(msg) {
      if (!msg || typeof msg !== 'object') {
        return;
      }
      if (msg.tipo === 'pronto') {
        setTimeout(() => {
          despachar({
            tipo: 'estado-inicial',
            modelos,
            contasClaude,
            cartoes: cartoesExemplo,
            conversa,
            opcoesEsgotadas: [],
            emExecucao: false,
          });
        }, 0);
        return;
      }

      if (msg.tipo === 'atualizar-cotas') {
        despachar({ tipo: 'cotas', cartoes: cartoesExemplo });
        return;
      }

      if (msg.tipo === 'nova-conversa') {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        conversa = null;
        despachar({ tipo: 'conversa-limpa' });
        return;
      }

      if (msg.tipo === 'parar') {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        despachar({ tipo: 'execucao-finalizada', interrompido: true, conversa });
        return;
      }

      if (msg.tipo === 'enviar') {
        if (!conversa) {
          conversa = {
            id: 'preview-1',
            provedor: msg.provedor || 'claude',
            conta: msg.conta || 'dev',
            modelo: msg.modelo || 'claude-sonnet-5-6',
            estado: 'ativa',
            mensagens: [],
          };
        }
        conversa.mensagens.push({ de: 'voce', texto: msg.texto });
        const modelo = msg.modelo || 'claude-sonnet-5-6';
        const motivo =
          msg.modo === 'auto'
            ? 'Tarefa geral de código e implementação, melhor atendida pelo Sonnet.'
            : '';

        despachar({ tipo: 'execucao-iniciada', conversa, modelo, motivo });
        timer = setTimeout(() => {
          const resposta =
            'Exemplo de resposta no modo prévia.\n\n```ts\nexport const status = "ok";\n```';
          despachar({ tipo: 'stream-texto', texto: resposta });
          conversa.mensagens.push({ de: 'agente', texto: resposta, modelo, motivo });
          despachar({ tipo: 'execucao-finalizada', interrompido: false, conversa });
          timer = null;
        }, 120);
      }
    },
  });
})();
