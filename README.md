# 🤖 Agent Skill Manager

<div align="center">

![VSCode](https://img.shields.io/badge/VSCode-Extension-007ACC?style=for-the-badge&logo=visual-studio-code&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.4-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)

**Gerencie Skills, MCPs e Plugins do seu ecossistema AI diretamente no VSCode**

</div>

---

## 📋 Sobre

Extensão VSCode que adiciona uma sidebar dedicada para **visualizar, editar, ativar/desativar e gerenciar** todo o ecossistema de Skills, MCPs e Plugins do Antigravity/Claude.

## ✨ Features

- 🗂️ **Sidebar com Tree Views** — Skills, MCPs e Plugins organizados hierarquicamente
- 🔄 **Toggle On/Off** — Ative ou desative skills com um clique
- ➕ **Criar Skills** — Wizard para criar novas skills com template
- 🗑️ **Deletar Skills** — Remoção segura com confirmação
- 🔍 **Busca Rápida** — Quick Pick para encontrar skills por nome
- 📄 **Visualização** — Clique para abrir SKILL.md, schemas JSON, plugin.json
- 📋 **Copiar Schemas** — Copie schemas MCP para o clipboard
- 🔗 **Links Diretos** — Abra repositórios de plugins no browser
- 👁️ **Auto-refresh** — File watchers atualizam a UI automaticamente
- 📊 **Status Bar** — Contagem de skills, MCPs e plugins na barra inferior

## 🚀 Instalação

```bash
# Clone o repositório
git clone https://github.com/rafael-torres-nantes/Project-AgentSkillManager.git

# Instale dependências
cd Project-AgentSkillManager
npm install

# Compile
npm run compile

# Abra no VSCode e pressione F5 para testar
code .
```

## ⚙️ Configurações

| Setting | Default | Descrição |
|---|---|---|
| `agentSkillManager.skillsPath` | `~/.gemini/config/skills/` | Caminho das skills |
| `agentSkillManager.mcpPath` | `~/.gemini/antigravity-cli/mcp/` | Caminho dos MCPs |
| `agentSkillManager.pluginsPath` | `~/.gemini/config/plugins/` | Caminho dos plugins |
| `agentSkillManager.autoRefresh` | `true` | Auto-refresh quando arquivos mudam |
| `agentSkillManager.showBuiltinSkills` | `true` | Mostrar skills builtin |

## ⌨️ Atalhos

| Atalho | Comando |
|---|---|
| `Ctrl+Alt+R` | Refresh All |
| `Ctrl+Alt+S` | Search Skills |
| `Ctrl+Alt+D` | Open Dashboard |

## 🏗️ Stack

- **TypeScript 5.4** — Linguagem principal
- **VSCode Extension API** — TreeDataProvider, WebviewPanel, FileSystemWatcher
- **esbuild** — Bundling rápido
- **YAML frontmatter** — Parsing de metadados de skills

## 📁 Estrutura

```
Project-AgentSkillManager/
├── src/
│   ├── extension.ts              # Entry point
│   ├── models/
│   │   └── types.ts              # Interfaces compartilhadas
│   ├── providers/
│   │   ├── SkillTreeProvider.ts  # Tree view de skills
│   │   ├── McpTreeProvider.ts    # Tree view de MCPs
│   │   └── PluginTreeProvider.ts # Tree view de plugins
│   └── services/
│       ├── ConfigService.ts      # Gerência de configuração
│       ├── FileService.ts        # Operações de filesystem
│       └── SkillParser.ts        # Parser de SKILL.md
├── resources/
│   └── icon.svg                  # Ícone da activity bar
├── docs/                         # Documentação do projeto
└── package.json                  # Manifest da extensão
```

---

<div align="center">

Feito por [Rafael Torres Nantes](https://github.com/rafael-torres-nantes)

</div>
