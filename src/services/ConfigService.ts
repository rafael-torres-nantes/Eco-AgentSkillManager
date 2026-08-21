import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import { Ecosystem } from '../models/types.js';

/**
 * Gerencia as configurações da extensão e resolve os caminhos padrão
 * para skills, MCPs e plugins nos ecossistemas Claude e Gemini.
 */
export class ConfigService {
  private static readonly SECTION = 'agentSkillManager';
  private static _extensionPath: string | null = null;

  /** Retorna o home directory do usuário */
  private static get homedir(): string {
    return os.homedir();
  }

  /** Define o caminho de instalação da extensão (chamado 1x em activate()). */
  static setExtensionPath(extensionPath: string): void {
    this._extensionPath = extensionPath;
  }

  // --- Skills ---

  static get claudeSkillsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('claude.skillsPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.claude', 'skills');
  }

  static get geminiSkillsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('gemini.skillsPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.gemini', 'config', 'skills');
  }

  static getSkillsPath(ecosystem: Ecosystem): string {
    return ecosystem === 'claude' ? this.claudeSkillsPath : this.geminiSkillsPath;
  }

  // --- MCP Servers ---

  static get claudeMcpConfigPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('claude.mcpConfigPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.claude.json');
  }

  static get claudeAgentsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('claude.agentsPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.claude', 'agents');
  }

  // --- GEMINI (Antigravity) ---

  static get geminiMcpPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('gemini.mcpPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.gemini', 'antigravity-cli', 'mcp');
  }

  static get geminiAgentsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('gemini.agentsPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.gemini', 'config', 'agents');
  }

  // --- Plugins ---

  static get claudePluginsConfigPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('claude.pluginsConfigPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.claude', 'plugins', 'installed_plugins.json');
  }

  static get geminiPluginsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('gemini.pluginsPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.gemini', 'config', 'plugins');
  }

  // --- Builtin Skills ---
  
  static get geminiBuiltinSkillsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('gemini.builtinSkillsPath', '');
    return configured && configured.trim() !== '' ? configured : path.join(this.homedir, '.gemini', 'antigravity-cli', 'builtin', 'skills');
  }

  // --- Rotinas / Loops ---

  /**
   * Caminho para os scripts .ps1 do AI Ecosystem Control.
   * Se vazio, assume a pasta irmã da própria extensão (convenção de repos
   * lado a lado do Rafael) — sem depender de letra de drive fixa.
   */
  static get aiEcosystemScriptsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('aiEcosystem.scriptsPath', '');
    if (configured && configured.trim() !== '') {
      return configured;
    }
    const base = this._extensionPath ? path.dirname(this._extensionPath) : this.homedir;
    return path.join(base, 'Project-AIEcosystemControl', 'scripts');
  }

  // --- Geral ---

  /** Se deve atualizar automaticamente quando arquivos mudam */
  static get autoRefresh(): boolean {
    return vscode.workspace.getConfiguration(this.SECTION).get<boolean>('autoRefresh', true);
  }

  /** Se deve mostrar skills builtin */
  static get showBuiltinSkills(): boolean {
    return vscode.workspace.getConfiguration(this.SECTION).get<boolean>('showBuiltinSkills', true);
  }

  /**
   * Monitora mudanças na configuração e dispara callback.
   */
  static watchConfiguration(callback: () => void): vscode.Disposable {
    return vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration(this.SECTION)) {
        callback();
      }
    });
  }

  /**
   * Abre as settings da extensão no editor.
   */
  static openSettings(): void {
    vscode.commands.executeCommand('workbench.action.openSettings', `@ext:rafael-torres-nantes.agent-skill-manager`);
  }
}
