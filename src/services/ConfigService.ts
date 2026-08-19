import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';

/**
 * Gerencia as configurações da extensão e resolve os caminhos padrão
 * para skills, MCPs e plugins no ecossistema Gemini/Antigravity.
 */
export class ConfigService {
  private static readonly SECTION = 'agentSkillManager';

  /** Retorna o home directory do usuário */
  private static get homedir(): string {
    return os.homedir();
  }

  /** Caminho para a pasta de skills do usuário */
  static get skillsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('skillsPath', '');
    if (configured && configured.trim().length > 0) {
      return configured;
    }
    return path.join(this.homedir, '.gemini', 'config', 'skills');
  }

  /** Caminho para a pasta de servidores MCP */
  static get mcpPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('mcpPath', '');
    if (configured && configured.trim().length > 0) {
      return configured;
    }
    return path.join(this.homedir, '.gemini', 'antigravity-cli', 'mcp');
  }

  /** Caminho para a pasta de plugins */
  static get pluginsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('pluginsPath', '');
    if (configured && configured.trim().length > 0) {
      return configured;
    }
    return path.join(this.homedir, '.gemini', 'config', 'plugins');
  }

  /** Caminho para a pasta de skills builtin do Antigravity */
  static get builtinSkillsPath(): string {
    const configured = vscode.workspace.getConfiguration(this.SECTION).get<string>('builtinSkillsPath', '');
    if (configured && configured.trim().length > 0) {
      return configured;
    }
    return path.join(this.homedir, '.gemini', 'antigravity-cli', 'builtin', 'skills');
  }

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
