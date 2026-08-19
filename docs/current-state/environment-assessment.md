# Agent Skill Manager — Estado Atual do Projeto

## Overview

Extensão VSCode para gerenciar Skills, MCPs e Plugins do ecossistema AI (Antigravity/Claude).

## Ecossistema Descoberto

| Componente | Localização | Quantidade |
|---|---|---|
| User Skills | `~/.gemini/config/skills/` | 25 skills |
| Builtin Skills | `~/.gemini/antigravity-cli/builtin/skills/` | 3 skills |
| MCP Servers | `~/.gemini/antigravity-cli/mcp/` | 1 server (notion, 24 tools) |
| Plugins | `~/.gemini/config/plugins/` | 3 plugins (chrome-devtools, gemini-api, google-agy-sdk) |

## Formato dos Dados

### Skills
- Cada skill é uma pasta com um `SKILL.md`
- O `SKILL.md` tem frontmatter YAML com `name`, `description`, `allowed-tools`
- Subpastas opcionais: `rules/`, `references/`, `scripts/`, `examples/`
- Skill desativada: `SKILL.md` renomeado para `SKILL.md.disabled`

### MCP Servers
- Cada server é uma pasta dentro de `mcp/`
- Contém arquivos `.json` (schemas das tools)
- Pode ter `instructions.md`

### Plugins
- Cada plugin tem um `plugin.json` com metadados
- Pode ter subpasta `skills/` com skills embutidas
