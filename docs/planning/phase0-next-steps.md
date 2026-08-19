# Planejamento — Próximos Passos

## Fase 0 ✅ — Scaffolding (Completa)
- [x] Repositório inicializado
- [x] `package.json` com contributes completos
- [x] TypeScript + esbuild configurado
- [x] Providers implementados (Skill, MCP, Plugin)
- [x] Serviços (FileService, ConfigService, SkillParser)
- [x] Comandos registrados (15 comandos)
- [x] File watchers para auto-refresh
- [x] Status bar item
- [x] `.vscode/launch.json` e `tasks.json`
- [x] Documentação `docs/`

## Fase 1 — Validação e Teste
- [ ] `npm install` e primeiro build
- [ ] F5 para testar no Extension Development Host
- [ ] Verificar se skills aparecem corretamente na sidebar
- [ ] Verificar MCPs e Plugins
- [ ] Testar toggle on/off de skills
- [ ] Testar criação de nova skill
- [ ] Testar busca de skills via Quick Pick

## Fase 2 — Refinamentos
- [ ] Melhorar parsing de frontmatter para multi-line descriptions
- [ ] Adicionar badges dinâmicos no tree view
- [ ] Feedback visual ao toggle (decorations)
- [ ] Melhorar ícones por tipo de skill

## Fase 3 — Webview Dashboard
- [ ] Painel com visão geral do ecossistema
- [ ] Filtros e busca
- [ ] Renderização de SKILL.md como HTML

## Questões Abertas
- Como persistir estado de "desativado" sem renomear arquivo? (JSON de estado vs rename)
- Suporte a múltiplos diretórios de skills? (Claude vs Antigravity)
