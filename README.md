# Agent Skill Manager (VS Code Extension)

## 👨‍💻 Projeto desenvolvido por:
[Rafael Torres Nantes](https://github.com/rafael-torres-nantes)

## Índice

* [📚 Contextualização do projeto](#-contextualização-do-projeto)
* [🛠️ Tecnologias/Ferramentas utilizadas](#%EF%B8%8F-tecnologiasferramentas-utilizadas)
* [🖥️ Funcionamento do sistema](#%EF%B8%8F-funcionamento-do-sistema)
   * [🧩 Parte 1 - Backend](#-parte-1---backend)
   * [🎨 Parte 2 - Frontend](#-parte-2---frontend)
* [🔀 Arquitetura da aplicação](#-arquitetura-da-aplicação)
* [📁 Estrutura do projeto](#-estrutura-do-projeto)
* [📌 Como executar o projeto](#-como-executar-o-projeto)
* [🕵️ Dificuldades Encontradas](#%EF%B8%8F-dificuldades-encontradas)

## 📚 Contextualização do projeto

O **Agent Skill Manager** é uma extensão para o **VS Code** que reúne numa tela o ecossistema de agentes de IA
que uso no dia a dia. A barra lateral mostra as **skills**, os **servidores MCP**, os **agentes**, os **plugins**
e os **scripts** do **Claude** e do **Gemini**. O **Painel de Agentes** mostra quanto resta de cota em cada conta
e traz um chat que usa o Claude, o Gemini ou o GPT na pasta aberta.

![Barra lateral com skills, MCPs, agentes, plugins e rotinas ao lado do painel, com as cotas por conta e uma resposta do Gemini no chat](docs/images/visao-geral.png)

*A extensão aberta num projeto de exemplo. À esquerda, o que está instalado na máquina. No centro, a cota de cada
conta. À direita, um pedido que o modo Auto mandou para o Gemini. Os e-mails foram trocados por um endereço fictício.*

### Funcionalidades

- 🛰️ **Painel (Missão e Chat):** cota restante das contas do Claude, do Antigravity e do Codex, com um chat que usa
  qualquer um deles.
- 🗂️ **Barra lateral:** cinco listas (Skills, MCP Servers, Agents, Plugins e Routines & Loops), separadas por
  ecossistema.
- 🔄 **Ligar e desligar skills:** uma caixa de seleção renomeia `SKILL.md` para `SKILL.md.disabled` e vice-versa. Se a
  pasta serve ao Claude e ao Gemini, um aviso diz que a mudança valeu para os dois.
- ➕ **Criar e excluir skills:** a criação pergunta o ecossistema. A exclusão pede confirmação e manda a
  pasta para a Lixeira. Se a skill é um atalho, a pasta original fica; se a mesma pasta serve ao Claude
  e ao Gemini, a pergunta avisa que ela sai dos dois.
- 🔍 **Busca rápida:** encontra uma skill pelo nome.
- 📄 **Abrir e copiar:** abre o `SKILL.md`, o `plugin.json` e o schema das ferramentas MCP, que também pode ser copiado.
- 🚀 **Terminais prontos:** inicia o `claude` ou o `agy` num terminal com um clique.
- 👁️ **Atualização automática:** a lista muda quando os arquivos mudam no disco, e a barra de status mostra os totais.

## 🛠️ Tecnologias/Ferramentas utilizadas

[<img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">](https://www.typescriptlang.org/)
[<img src="https://img.shields.io/badge/Visual_Studio_Code-007ACC?logo=visual-studio-code&logoColor=white">](https://code.visualstudio.com/)
[<img src="https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white">](https://nodejs.org/)
[<img src="https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white">](https://github.com/)

## 🖥️ Funcionamento do sistema

### 🧩 Parte 1 - Backend

A extensão é escrita em **TypeScript**, com a **API de extensões do VS Code**, e empacotada com o **esbuild**.

* **Entrada:** `src/extension.ts` registra os comandos, as listas, os observadores de arquivo e a barra de status.
* **Listas da barra lateral** (`src/providers/`), uma por seção:
   * `SkillTreeProvider.ts`: skills do Claude, do Gemini e as que já vêm com o Antigravity.
   * `McpTreeProvider.ts`: servidores do Gemini, lidos das pastas, e do Claude, lidos de `~/.claude.json` e de
     `claude mcp list`.
   * `AgentTreeProvider.ts`: subagentes de cada ecossistema.
   * `PluginTreeProvider.ts`: plugins, a partir do `installed_plugins.json` do Claude e das pastas do Gemini.
   * `RoutineTreeProvider.ts`: scripts `.ps1` do ecossistema. Rotinas na nuvem e loops locais aparecem na lista,
     mas ainda não têm fonte de dados.
* **Serviços** (`src/services/`): `ConfigService.ts` resolve os caminhos, `FileService.ts` acessa o disco,
  `SkillParser.ts` lê o cabeçalho do `SKILL.md` e `McpCliService.ts` interpreta a saída de `claude mcp list`.
* **Painel** (`src/hub/`):
   * `HubPanel.ts`: recebe o pedido, controla a execução e salva a conversa.
   * `roteador.ts`: escolhe o modelo no modo Auto.
   * `provedores.ts`: monta o comando de cada CLI e interpreta a resposta.
   * `processos.ts`: inicia e encerra o CLI.
   * `cota.ts` e `conversas.ts`: leem a cota e guardam o histórico.

### 🎨 Parte 2 - Frontend

O Painel de Agentes é uma webview em HTML, CSS e JavaScript puros (`media/hub.html`, `media/hub.css` e
`media/hub.js`). Abra com `Ctrl+Alt+D` ou pelo ícone na barra da extensão. Ele chama os programas oficiais
`claude`, `agy` e `codex`, já instalados e com login feito, e não lê arquivo de credencial.

![Painel de Agentes recém-aberto, com os cartões de cota à esquerda e exemplos de pedido no chat](docs/images/painel.png)

- **Missão:** mostra quanto resta de cota e quando renova. Quando não consegue ler, o cartão diz `sem leitura`.
- **Chat:** no modo Auto, o painel escolhe o modelo e mostra o motivo. No modo Escolher, você define a IA, a conta
  e o modelo. A conversa fica salva por projeto.
- **Permissão:** o agente só lê os arquivos, até você ligar `Pode editar arquivos`.
- **Parar:** encerra o agente e marca a resposta como `Interrompido.`

No modo Auto, as palavras do pedido decidem:

| O pedido fala em | Vai para |
|---|---|
| Arquitetura, decisão, investigação, diagnóstico | Claude Opus 5.6 |
| Todos os arquivos, a pasta inteira, o repositório inteiro | Gemini 4 Neon |
| Renomear, ortografia, formatação | Claude Haiku 5.5 |
| Qualquer outra tarefa | Claude Sonnet 5.6 |

Quando a cota acaba, a conversa é mantida e você decide onde continuar. **O painel nunca troca de conta sozinho.**

![Faixa de limite atingido no chat, com botões para continuar em outra conta do Claude, no Gemini ou no Codex](docs/images/cota-esgotada.png)

### Configurações

| Setting | Default | Descrição |
|---|---|---|
| `agentSkillManager.claude.skillsPath` | `~/.claude/skills/` | Caminho absoluto para a pasta de skills do Claude |
| `agentSkillManager.gemini.skillsPath` | `~/.gemini/config/skills/` | Caminho absoluto para a pasta de skills do Gemini |
| `agentSkillManager.claude.mcpConfigPath` | `~/.claude.json` | Arquivo de configuração de MCPs do Claude |
| `agentSkillManager.gemini.mcpPath` | `~/.gemini/antigravity-cli/mcp/` | Pasta de MCPs locais do Gemini |
| `agentSkillManager.claude.pluginsConfigPath` | `~/.claude/plugins/installed_plugins.json` | Manifesto de plugins do Claude |
| `agentSkillManager.gemini.pluginsPath` | `~/.gemini/config/plugins/` | Caminho dos plugins do Gemini |
| `agentSkillManager.gemini.builtinSkillsPath` | `~/.gemini/antigravity-cli/builtin/skills/` | Skills que já vêm com o Antigravity |
| `agentSkillManager.showBuiltinSkills` | `true` | Mostra as skills que já vêm com o Antigravity |
| `agentSkillManager.aiEcosystem.scriptsPath` | `Eco-AIEcosystemControl/scripts`, ao lado da extensão | Pasta dos scripts `.ps1` da lista de rotinas |
| `agentSkillManager.autoRefresh` | `true` | Atualiza as listas quando os arquivos mudam |
| `agentSkillManager.contasClaude` | `~/.claude-dev` e `~/.claude-rafael` | Contas do Claude mostradas no painel, cada uma com a própria pasta de configuração |

### Duas contas do Claude

Faça o login de cada conta na pasta dela:

```powershell
$env:CLAUDE_CONFIG_DIR = "$env:USERPROFILE\.claude-dev"; claude auth login
```

Continuar a mesma conversa na outra conta exige que as duas pastas compartilhem a subpasta `projects`, por
exemplo com uma junção do Windows (`mklink /J`).

### Atalhos

| Atalho | Comando |
|---|---|
| `Ctrl+Alt+R` | Refresh All |
| `Ctrl+Alt+S` | Search Skills |
| `Ctrl+Alt+D` | Open Dashboard |

## 🔀 Arquitetura da aplicação

A barra lateral e o painel são independentes. A barra lateral lê os arquivos que o Claude e o Gemini já guardam no
disco e mostra cada tipo numa lista. O painel não chama nenhuma API direto: ele abre o CLI de cada provedor como
processo e repassa a resposta para a tela conforme o texto chega.

![Diagrama da arquitetura: o disco alimenta os serviços e as cinco listas; o painel fala com os CLIs claude, agy e codex](docs/images/arquitetura.png)

No chat, o pedido passa pela escolha do modelo e pela conferência da cota antes de chegar ao CLI. Se o limite
aparecer antes ou durante a execução, o painel para e oferece os outros destinos. O histórico vai junto com a
escolha, para a conversa continuar de onde parou.

![Diagrama do fluxo do chat: pedido, escolha do modelo, conferência da cota, CLI e resposta, com desvio para os botões de continuação](docs/images/fluxo-chat.png)

Os dois diagramas são gerados por `docs/images/gerar_diagramas.py`, que lê os modelos e o total de listas direto do
código. O script usa a minha skill `diagram-forge`, que não vem neste repositório.

## 📁 Estrutura do projeto

```
Eco-AgentSkillManager/
├── src/
│   ├── extension.ts    # Entrada: comandos, listas, observadores e barra de status
│   ├── hub/            # Painel: cota, roteador, provedores, processos e conversas
│   ├── models/         # Tipos compartilhados
│   ├── providers/      # Uma lista da barra lateral por arquivo
│   └── services/       # Caminhos, disco, SKILL.md, ícones e claude mcp list
├── media/              # Tela do painel (HTML, CSS e JS)
├── resources/          # Ícones
├── test/
│   ├── aceite/         # Critérios de aceite do painel
│   ├── regressao/      # Defeitos já corrigidos
│   └── preview/        # Tela do painel aberta no navegador, com dados falsos
├── docs/
│   └── images/         # Prints, diagramas e o gerador dos diagramas
├── esbuild.js          # Empacotamento
├── package.json        # Manifesto da extensão
└── README.md
```

## 📌 Como executar o projeto

**Antes de começar:** Node.js, VS Code 1.85 ou mais novo e, para usar o painel, pelo menos um dos CLIs (`claude`,
`agy` ou `codex`) instalado e com login feito. A barra lateral funciona sem eles.

1. **Clone o repositório e instale as dependências:**
   ```bash
   git clone https://github.com/rafael-torres-nantes/Eco-AgentSkillManager.git
   cd Eco-AgentSkillManager
   npm install
   ```

2. **Gere o pacote e instale no VS Code:**
   ```bash
   npx @vscode/vsce package --no-dependencies
   code --install-extension agent-skill-manager-0.1.0.vsix --force
   ```

3. **Abra a extensão:** clique no ícone dela na barra de atividades ou use `Ctrl+Alt+D` para ir direto ao painel.

Para desenvolver, abra a pasta no VS Code e pressione `F5`: uma segunda janela abre com a extensão carregada.
Antes de enviar uma mudança:

```bash
npm run compile
npm run lint
npm test
```

## 🕵️ Dificuldades Encontradas

- **Listas zeradas durante a carga:** o próprio `claude` regrava `~/.claude.json`, o que disparava uma nova leitura
  no meio da anterior e deixava a barra de status em zero. Agora cada lista é montada à parte e trocada inteira no
  fim, com uma espera curta entre eventos.
- **Dois formatos de MCP:** o Gemini guarda um schema por ferramenta em pastas, e o Claude junta tudo num arquivo só.
  Cada um tem a própria leitura, e os conectores remotos do Claude só aparecem em `claude mcp list`.
- **Três CLIs, três formatos de resposta:** cada programa envia o texto, os erros e o aviso de limite de um jeito.
  `provedores.ts` converte tudo para os mesmos eventos, e o painel não precisa saber quem respondeu.
- **Conversa presa à conta:** o Claude só retoma uma sessão na pasta e na conta em que ela nasceu. Por isso, a troca
  de conta leva o histórico no pedido ou usa a subpasta `projects` compartilhada.
