# Agent Skill Manager (VS Code Extension)

## 👨‍💻 Projeto desenvolvido por:
[Rafael Torres Nantes](https://github.com/rafael-torres-nantes)

## Índice

* [📚 Contextualização do projeto](#-contextualização-do-projeto)
* [🛠️ Tecnologias/Ferramentas utilizadas](#%EF%B8%8F-tecnologiasferramentas-utilizadas)
* [🖥️ Funcionamento do sistema](#%EF%B8%8F-funcionamento-do-sistema)
   * [🧩 Parte 1 - Backend](#parte-1---backend)
* [🔀 Arquitetura da aplicação](#arquitetura-da-aplicação)
* [📁 Estrutura do projeto](#estrutura-do-projeto)
* [📌 Como executar o projeto](#como-executar-o-projeto)
* [🕵️ Dificuldades Encontradas](#%EF%B8%8F-dificuldades-encontradas)

## 📚 Contextualização do projeto

O **Agent Skill Manager** é uma extensão para **VSCode** que centraliza o gerenciamento de **Skills**, **MCP Servers** e **Plugins** do ecossistema de agentes AI (Antigravity/Claude). A extensão adiciona uma sidebar dedicada na Activity Bar com tree views hierárquicas, permitindo visualizar, criar, ativar/desativar e deletar skills, inspecionar schemas de ferramentas MCP e abrir repositórios de plugins — tudo sem sair do editor. Suporta a estrutura de diretórios do **Claude** e do **Gemini** simultaneamente!

### Funcionalidades

- 🛰️ **Painel (Missão e Chat)** — Cota restante das contas do Claude, do Antigravity e do Codex numa tela, e um chat que usa qualquer um deles na pasta aberta.
- 🗂️ **Sidebar com Tree Views** — Skills, MCPs e Plugins organizados hierarquicamente por Ecossistema (Claude/Gemini).
- 🔄 **Toggle On/Off Interativo** — Ative ou desative skills clicando dinamicamente em *Checkboxes* nativos.
- 🚀 **Terminais One-Click** — Inicie sessões do `agy` e `claude` direto pela barra de título.
- ➕ **Criar Skills** — Wizard para criar novas skills escolhendo o ecossistema alvo.
- 🗑️ **Deletar Skills** — Remoção segura com confirmação.
- 🔍 **Busca Rápida** — Quick Pick para encontrar skills por nome.
- 📄 **Visualização** — Clique para abrir `SKILL.md`, schemas JSON, `plugin.json`.
- 📋 **Copiar Schemas** — Copie schemas MCP para o clipboard.
- 🔗 **Links Diretos** — Abra repositórios de plugins no browser.
- 👁️ **Auto-refresh** — File watchers e debounce hook atualizam a UI automaticamente contra edições em arquivos e pastas.

## 🛠️ Tecnologias/Ferramentas utilizadas

[<img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">](https://www.typescriptlang.org/)
[<img src="https://img.shields.io/badge/Visual_Studio_Code-007ACC?logo=visual-studio-code&logoColor=white">](https://code.visualstudio.com/)
[<img src="https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white">](https://nodejs.org/)
[<img src="https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white">](https://github.com/)

## 🖥️ Funcionamento do sistema

### 🧩 Parte 1 - Backend

A extensão foi desenvolvida em **TypeScript 5.4** usando a **VSCode Extension API**, seguindo uma arquitetura de providers e services. Os principais módulos são:

* **Entry point**: `src/extension.ts` — Registra comandos, inicializa os providers, cria file watchers, injeta terminais e o status bar item. Coordena a ativação e desativação da extensão e dos checkboxes dinâmicos.
* **Providers** (Tree Data): Implementam `TreeDataProvider` para renderizar cada seção da sidebar:
   * `src/providers/SkillTreeProvider.ts` — Descobre e exibe skills (Gemini, Claude, Builtin) com suporte a checkboxes e promises seguras para debounce.
   * `src/providers/McpTreeProvider.ts` — Lista servidores MCP do Gemini (diretórios) e os globais do Claude (via `~/.claude.json`).
   * `src/providers/PluginTreeProvider.ts` — Exibe plugins e desempacota o manifesto `installed_plugins.json` do Claude.
* **Services**: Lógica de negócio desacoplada dos providers:
   * `src/services/ConfigService.ts` — Resolve e expõe múltiplos caminhos base de ecossistemas paralelos de IA.
   * `src/services/FileService.ts` — Operações de filesystem.
   * `src/services/SkillParser.ts` — Parser de `SKILL.md` que extrai frontmatter YAML.

### Configurações

| Setting | Default | Descrição |
|---|---|---|
| `agentSkillManager.claude.skillsPath` | `~/.claude/skills/` | Caminho absoluto para a pasta de skills do Claude |
| `agentSkillManager.gemini.skillsPath` | `~/.gemini/config/skills/` | Caminho absoluto para a pasta de skills do Gemini |
| `agentSkillManager.claude.mcpConfigPath` | `~/.claude.json` | Arquivo de configuração de MCPs do Claude |
| `agentSkillManager.gemini.mcpPath` | `~/.gemini/antigravity-cli/mcp/` | Pasta de MCPs locais do Gemini |
| `agentSkillManager.claude.pluginsConfigPath` | `~/.claude/plugins/installed_plugins.json` | Manifesto de plugins do Claude |
| `agentSkillManager.gemini.pluginsPath` | `~/.gemini/config/plugins/` | Caminho dos plugins do Gemini |
| `agentSkillManager.contasClaude` | `~/.claude-dev` e `~/.claude-rafael` | Contas do Claude mostradas no painel, cada uma com a própria pasta de configuração |

### Painel

Abra com `Ctrl+Alt+D` ou pelo ícone na barra da extensão. Ele chama os programas oficiais `claude`, `agy` e
`codex`, já instalados e com login feito, e não lê arquivo de credencial.

- **Missão:** mostra quanto resta de cota e quando renova. Quando não consegue ler, o cartão diz `sem leitura`.
- **Chat:** no modo Auto, o painel escolhe o modelo e mostra o motivo. No modo Escolher, você define provedor,
  modelo e conta. A conversa fica salva por projeto.
- **Permissão:** o agente só lê os arquivos, até você ligar `Pode editar arquivos`.
- **Cota esgotada:** a conversa é mantida e você decide se continua na outra conta ou no Gemini. O painel nunca
  troca de conta sozinho.

Para usar duas contas do Claude, faça o login de cada uma na pasta dela:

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

A extensão segue o padrão **Provider + Service**. Os `TreeDataProvider`s controlam checkboxes nativos da nova API do VS Code. O `ConfigService` orquestra múltiplos diretórios simultâneos. Watchers com debounce automático protegem contra "glitches" em edições massivas, gerindo FileSystemEvents.

## 📁 Estrutura do projeto

```
Project-AgentSkillManagerVSCodeExtension/
├── src/
│   ├── extension.ts              # Entry point — registro de comandos e providers
│   ├── hub/                      # Painel: cota, roteador, provedores, processos e conversas
│   ├── models/
│   │   └── types.ts              # Interfaces e tipo 'Ecosystem'
│   ├── providers/
│   │   ├── SkillTreeProvider.ts  # Tree view de skills (suporta checkboxes)
│   │   ├── McpTreeProvider.ts    # Tree view de MCP servers
│   │   └── PluginTreeProvider.ts # Tree view de plugins
│   └── services/
│       ├── ConfigService.ts      # Resolução de caminhos dual-ecosystem
│       ├── FileService.ts        # Operações de filesystem
│       └── SkillParser.ts        # Parser de SKILL.md
├── media/                        # Tela do painel (HTML, CSS e JS)
├── test/                         # Testes de aceite e de regressão (npm test)
├── resources/
│   └── icon.svg                  # Ícone da Activity Bar
├── package.json                  # Manifest da extensão VSCode
└── README.md
```

## 📌 Como executar o projeto

1. **Clone o repositório:**
   ```bash
   git clone https://github.com/rafael-torres-nantes/Project-AgentSkillManagerVSCodeExtension.git
   ```

2. **Instale as dependências:**
   ```bash
   cd Project-AgentSkillManagerVSCodeExtension
   npm install
   ```

3. **Compile o projeto:**
   ```bash
   npm run compile
   ```

4. **Teste no VSCode:**
   Abra o projeto no VSCode e pressione `F5` para iniciar o Extension Development Host.

## 🕵️ Dificuldades Encontradas

- **Checkboxes Glitches:** Renomear arquivos acionava File Watchers repetidas vezes, quebrando a leitura da árvore; foi solucionado adicionando Debounce e Promise Locks em `loadAllSkills`.
- **Múltiplos formatos MCP:** O Gemini lê os schemas de ferramentas locais, o Claude empacota tudo num registro no seu próprio global dotfile. Foi preciso instanciar _parsers_ variados.
