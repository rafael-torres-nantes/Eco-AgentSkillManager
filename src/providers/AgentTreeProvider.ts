import * as vscode from 'vscode';
import * as path from 'path';
import { Ecosystem } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';

export class AgentTreeItem extends vscode.TreeItem {
  constructor(
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'ecosystem' | 'agent' | 'file',
    public readonly ecosystem?: Ecosystem,
    public readonly filePath?: string,
    public readonly isEnabled: boolean = true
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  private setupItem(): void {
    switch (this.itemType) {
      case 'ecosystem':
        this.iconPath = this.ecosystem === 'claude' 
          ? new vscode.ThemeIcon('hub', new vscode.ThemeColor('charts.orange')) 
          : new vscode.ThemeIcon('sparkle', new vscode.ThemeColor('charts.blue'));
        this.contextValue = 'ecosystem';
        break;

      case 'agent':
        this.iconPath = this.isEnabled 
          ? new vscode.ThemeIcon('robot', new vscode.ThemeColor('charts.green'))
          : new vscode.ThemeIcon('circle-slash', new vscode.ThemeColor('disabledForeground'));
        this.contextValue = 'agent';
        this.description = this.isEnabled ? '' : '(desativado)';

        if (this.filePath) {
          this.command = {
            command: 'vscode.open',
            title: 'Open Agent File',
            arguments: [vscode.Uri.file(this.filePath)]
          };
          this.tooltip = `📁 \`${this.filePath}\``;
        }
        break;

      case 'file':
        this.iconPath = new vscode.ThemeIcon('file');
        this.contextValue = 'agentFile';
        if (this.filePath) {
          this.command = {
            command: 'vscode.open',
            title: 'Open File',
            arguments: [vscode.Uri.file(this.filePath)]
          };
        }
        break;
    }
  }
}

export class AgentTreeProvider implements vscode.TreeDataProvider<AgentTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<AgentTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private geminiAgents: AgentTreeItem[] = [];
  private claudeAgents: AgentTreeItem[] = [];

  get totalAgents(): number {
    return this.geminiAgents.length + this.claudeAgents.length;
  }

  refresh(): void {
    this.geminiAgents = [];
    this.claudeAgents = [];
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: AgentTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: AgentTreeItem): Promise<AgentTreeItem[]> {
    if (!element) {
      return this.getRootEcosystems();
    }

    if (element.itemType === 'ecosystem' && element.ecosystem) {
      return this.getAgentsForEcosystem(element.ecosystem);
    }

    return [];
  }

  private async getRootEcosystems(): Promise<AgentTreeItem[]> {
    await this.loadAgents();
    const roots: AgentTreeItem[] = [];

    roots.push(new AgentTreeItem(
      '🤖 Claude Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      'claude'
    ));

    roots.push(new AgentTreeItem(
      '🌌 Gemini Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      'gemini'
    ));

    return roots;
  }

  private getAgentsForEcosystem(ecosystem: Ecosystem): AgentTreeItem[] {
    return ecosystem === 'claude' ? this.claudeAgents : this.geminiAgents;
  }

  private async loadAgents(): Promise<void> {
    if (this.geminiAgents.length > 0 || this.claudeAgents.length > 0) {
      return;
    }

    this.geminiAgents = await this.scanAgentsDirectory(ConfigService.geminiAgentsPath, 'gemini');
    this.claudeAgents = await this.scanAgentsDirectory(ConfigService.claudeAgentsPath, 'claude');
  }

  private async scanAgentsDirectory(dirPath: string, ecosystem: Ecosystem): Promise<AgentTreeItem[]> {
    if (!(await FileService.existsAsync(dirPath))) {
      return [];
    }

    const items: AgentTreeItem[] = [];
    
    const files = await FileService.listFiles(dirPath);
    for (const file of files) {
      const isMd = file.endsWith('.md');
      const isJson = file.endsWith('.json');
      const isDisabled = file.endsWith('.disabled');
      
      if (isMd || isJson || isDisabled) {
        let label = file.replace('.md', '').replace('.json', '').replace('.disabled', '');
        const fullPath = path.join(dirPath, file);
        items.push(new AgentTreeItem(
          label,
          vscode.TreeItemCollapsibleState.None,
          'agent',
          ecosystem,
          fullPath,
          !isDisabled
        ));
      }
    }

    const dirs = await FileService.listDirectories(dirPath);
    for (const dir of dirs) {
      const fullPath = path.join(dirPath, dir);
      items.push(new AgentTreeItem(
        dir,
        vscode.TreeItemCollapsibleState.None,
        'agent',
        ecosystem,
        fullPath,
        true
      ));
    }

    return items.sort((a, b) => (a.label as string).localeCompare(b.label as string));
  }
}
