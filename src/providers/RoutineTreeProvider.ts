import * as vscode from 'vscode';
import * as path from 'path';
import { ScriptData, RoutineSourceId } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';
import { IconService } from '../services/IconService.js';

/**
 * Item da tree view de Rotinas & Loops.
 * Pode representar uma fonte raiz (cloud/loop/script), um estado de rotina
 * (placeholder funcional ou vazio explícito) ou um script .ps1 real.
 */
export class RoutineTreeItem extends vscode.TreeItem {
  constructor(
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'source' | 'routine' | 'script',
    public readonly sourceId?: RoutineSourceId,
    public readonly scriptData?: ScriptData
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  private setupItem(): void {
    switch (this.itemType) {
      case 'source':
        this.setupSourceItem();
        break;
      case 'routine':
        this.setupRoutineItem();
        break;
      case 'script':
        this.setupScriptItem();
        break;
    }
  }

  private setupSourceItem(): void {
    this.contextValue = `routineSource;${this.sourceId}`;
    switch (this.sourceId) {
      case 'cloud':
        this.iconPath = IconService.get('routine-cloud');
        break;
      case 'loop':
        this.iconPath = IconService.get('routine-local');
        break;
      case 'script':
        this.iconPath = IconService.get('routine-script');
        break;
    }
  }

  private setupRoutineItem(): void {
    this.contextValue = 'routinePlaceholder';

    if (this.sourceId === 'cloud') {
      this.iconPath = IconService.get('routine-cloud');
      this.description = 'sem acesso à API';

      const tooltipMd = new vscode.MarkdownString();
      tooltipMd.isTrusted = true;
      tooltipMd.appendMarkdown('### ☁️ Rotinas Cloud (RemoteTrigger / claude.ai)\n\n');
      tooltipMd.appendMarkdown('A extensão ainda não tem acesso à API do RemoteTrigger para listar rotinas cloud.\n\n');
      tooltipMd.appendMarkdown('[Configurar Paths](command:agentSkillManager.openSettings)');
      this.tooltip = tooltipMd;
    } else if (this.sourceId === 'loop') {
      this.iconPath = IconService.get('routine-local');
      this.description = 'nenhum loop registrado';

      const tooltipMd = new vscode.MarkdownString();
      tooltipMd.appendMarkdown('### 🔁 Loops Locais (/loop)\n\n');
      tooltipMd.appendMarkdown('Ainda não existe uma fonte de dados real para loops locais em execução.');
      this.tooltip = tooltipMd;
    }
  }

  private setupScriptItem(): void {
    if (!this.scriptData) { return; }

    this.iconPath = IconService.get('routine-script');
    this.contextValue = 'routineScript';
    this.description = this.scriptData.relativeDir ? `${this.scriptData.relativeDir}/` : '';

    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### ⚙️ ${this.scriptData.name}\n\n`);
    tooltipMd.appendMarkdown(`📁 \`${this.scriptData.fullPath}\`\n\n`);
    tooltipMd.appendMarkdown('Clique para rodar em um terminal integrado.');
    this.tooltip = tooltipMd;

    this.command = {
      command: 'agentSkillManager.runScript',
      title: 'Run Script',
      arguments: [this]
    };
  }
}

/**
 * TreeDataProvider para listar as 3 fontes de "coisa que roda sozinha":
 * rotinas cloud (RemoteTrigger), loops locais (/loop) e scripts do AI Ecosystem Control.
 */
export class RoutineTreeProvider implements vscode.TreeDataProvider<RoutineTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<RoutineTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private scripts: ScriptData[] = [];
  private loaded = false;

  get totalScripts(): number {
    return this.scripts.length;
  }

  refresh(): void {
    this.loaded = false;
    this.scripts = [];
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: RoutineTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: RoutineTreeItem): Promise<RoutineTreeItem[]> {
    if (!element) {
      return this.getRootSources();
    }

    if (element.itemType === 'source') {
      switch (element.sourceId) {
        case 'cloud':
          return [new RoutineTreeItem('RemoteTrigger indisponível', vscode.TreeItemCollapsibleState.None, 'routine', 'cloud')];
        case 'loop':
          return [new RoutineTreeItem('Nenhum loop local registrado', vscode.TreeItemCollapsibleState.None, 'routine', 'loop')];
        case 'script':
          return this.getScriptItems();
      }
    }

    return [];
  }

  private getRootSources(): RoutineTreeItem[] {
    const cloudItem = new RoutineTreeItem('☁️ Cloud Routines', vscode.TreeItemCollapsibleState.Collapsed, 'source', 'cloud');
    const loopItem = new RoutineTreeItem('🔁 Local Loops', vscode.TreeItemCollapsibleState.Collapsed, 'source', 'loop');
    const scriptItem = new RoutineTreeItem('⚙️ AI Ecosystem Scripts', vscode.TreeItemCollapsibleState.Collapsed, 'source', 'script');
    return [cloudItem, loopItem, scriptItem];
  }

  private async getScriptItems(): Promise<RoutineTreeItem[]> {
    await this.loadScripts();
    return this.scripts.map(script => new RoutineTreeItem(
      script.name,
      vscode.TreeItemCollapsibleState.None,
      'script',
      'script',
      script
    ));
  }

  private async loadScripts(): Promise<void> {
    if (this.loaded) {
      return;
    }

    const basePath = ConfigService.aiEcosystemScriptsPath;
    this.scripts = await this.scanScriptsRecursive(basePath, '');
    this.scripts.sort((a, b) => a.id.localeCompare(b.id));
    this.loaded = true;
  }

  private async scanScriptsRecursive(dirPath: string, relativeDir: string): Promise<ScriptData[]> {
    if (!(await FileService.existsAsync(dirPath))) {
      return [];
    }

    const results: ScriptData[] = [];

    const files = await FileService.listFiles(dirPath, '.ps1');
    for (const file of files) {
      results.push({
        id: relativeDir ? `${relativeDir}/${file}` : file,
        name: file,
        relativeDir,
        fullPath: path.join(dirPath, file)
      });
    }

    const dirs = await FileService.listDirectories(dirPath);
    for (const dir of dirs) {
      const childRelative = relativeDir ? `${relativeDir}/${dir}` : dir;
      const childResults = await this.scanScriptsRecursive(path.join(dirPath, dir), childRelative);
      results.push(...childResults);
    }

    return results;
  }
}
