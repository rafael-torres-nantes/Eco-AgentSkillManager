import * as vscode from 'vscode';

/**
 * Paleta de cores fixa por categoria de entidade, usada em todos os providers
 * para substituir as cores soltas que existiam antes (Fase 2 do roadmap).
 *
 * Não existe `charts.cyan` nativo no VS Code — `terminal.ansiCyan` é o token
 * built-in mais próximo de "ciano" utilizável como ThemeColor em qualquer contexto.
 */
export const Palette = {
  skillEnabled: new vscode.ThemeColor('charts.green'),
  skillDisabled: new vscode.ThemeColor('disabledForeground'),
  mcp: new vscode.ThemeColor('charts.blue'),
  plugin: new vscode.ThemeColor('charts.purple'),
  agent: new vscode.ThemeColor('charts.orange'),
  routine: new vscode.ThemeColor('terminal.ansiCyan')
} as const;
