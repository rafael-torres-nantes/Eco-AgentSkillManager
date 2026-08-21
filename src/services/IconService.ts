import * as vscode from 'vscode';
import * as path from 'path';

/**
 * Nomes válidos dos ícones custom em resources/icons/.
 */
export type IconName =
  | 'skill-active'
  | 'skill-disabled'
  | 'mcp'
  | 'plugin'
  | 'agent'
  | 'routine-cloud'
  | 'routine-local'
  | 'routine-script';

/**
 * Resolve os ícones SVG próprios (não-codicon) usados nas tree views,
 * a partir da pasta resources/icons/ empacotada com a extensão.
 */
export class IconService {
  private static extensionPath: string | null = null;

  static init(extensionPath: string): void {
    this.extensionPath = extensionPath;
  }

  static get(name: IconName): vscode.Uri {
    if (!this.extensionPath) {
      throw new Error('IconService.init() precisa ser chamado antes de get()');
    }
    return vscode.Uri.file(path.join(this.extensionPath, 'resources', 'icons', `${name}.svg`));
  }
}
