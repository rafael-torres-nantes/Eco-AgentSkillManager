import * as vscode from 'vscode';
import * as path from 'path';
import { McpServerData, McpToolData } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';

/**
 * Item da tree view de servidores MCP.
 * Pode representar um servidor MCP ou uma tool individual.
 */
export class McpTreeItem extends vscode.TreeItem {
  constructor(
    public readonly serverData: McpServerData | null,
    public readonly toolData: McpToolData | null,
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'server' | 'tool' | 'instructions'
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  private setupItem(): void {
    switch (this.itemType) {
      case 'server':
        this.setupServerItem();
        break;
      case 'tool':
        this.setupToolItem();
        break;
      case 'instructions':
        this.setupInstructionsItem();
        break;
    }
  }

  private setupServerItem(): void {
    if (!this.serverData) {return;}

    this.iconPath = new vscode.ThemeIcon('plug', new vscode.ThemeColor('charts.blue'));
    this.description = `${this.serverData.tools.length} tools`;
    this.contextValue = 'mcpServer';

    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### 🔌 ${this.serverData.id}\n\n`);
    tooltipMd.appendMarkdown(`**Tools:** ${this.serverData.tools.length}\n\n`);
    tooltipMd.appendMarkdown(`**Path:** \`${this.serverData.dirPath}\`\n`);
    if (this.serverData.hasInstructions) {
      tooltipMd.appendMarkdown(`\n📄 Has instructions.md`);
    }
    this.tooltip = tooltipMd;
  }

  private setupToolItem(): void {
    if (!this.toolData) {return;}

    this.iconPath = new vscode.ThemeIcon('wrench');
    this.contextValue = 'mcpTool';

    if (this.toolData.description) {
      const desc = this.toolData.description.length > 80
        ? this.toolData.description.substring(0, 80) + '...'
        : this.toolData.description;
      this.description = desc;
    }

    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### 🔧 ${this.toolData.name}\n\n`);
    if (this.toolData.description) {
      tooltipMd.appendMarkdown(`${this.toolData.description}\n\n`);
    }
    tooltipMd.appendMarkdown(`📁 \`${this.toolData.schemaPath}\``);
    this.tooltip = tooltipMd;

    // Clicar abre o schema JSON
    this.command = {
      command: 'vscode.open',
      title: 'Open Schema',
      arguments: [vscode.Uri.file(this.toolData.schemaPath)]
    };
  }

  private setupInstructionsItem(): void {
    this.iconPath = new vscode.ThemeIcon('book');
    this.contextValue = 'mcpInstructions';

    if (this.serverData?.dirPath) {
      const instructionsPath = path.join(this.serverData.dirPath, 'instructions.md');
      this.command = {
        command: 'vscode.open',
        title: 'Open Instructions',
        arguments: [vscode.Uri.file(instructionsPath)]
      };
    }
  }
}

/**
 * TreeDataProvider para listar servidores MCP e suas tools.
 */
export class McpTreeProvider implements vscode.TreeDataProvider<McpTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<McpTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private servers: McpServerData[] = [];

  refresh(): void {
    this.servers = [];
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: McpTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: McpTreeItem): Promise<McpTreeItem[]> {
    if (!element) {
      return this.getServerItems();
    }

    if (element.itemType === 'server' && element.serverData) {
      return this.getServerChildren(element.serverData);
    }

    return [];
  }

  /**
   * Retorna os items de servidores MCP.
   */
  private async getServerItems(): Promise<McpTreeItem[]> {
    await this.loadServers();

    return this.servers.map(server => new McpTreeItem(
      server,
      null,
      server.id,
      vscode.TreeItemCollapsibleState.Collapsed,
      'server'
    ));
  }

  /**
   * Retorna os filhos de um servidor: instructions.md + tools.
   */
  private getServerChildren(server: McpServerData): McpTreeItem[] {
    const children: McpTreeItem[] = [];

    // Instructions primeiro, se existir
    if (server.hasInstructions) {
      children.push(new McpTreeItem(
        server,
        null,
        'instructions.md',
        vscode.TreeItemCollapsibleState.None,
        'instructions'
      ));
    }

    // Tools
    for (const tool of server.tools) {
      children.push(new McpTreeItem(
        null,
        tool,
        tool.name,
        vscode.TreeItemCollapsibleState.None,
        'tool'
      ));
    }

    return children;
  }

  /**
   * Escaneia o diretório de MCPs e carrega os servidores.
   */
  private async loadServers(): Promise<void> {
    if (this.servers.length > 0) {
      return;
    }

    const mcpPath = ConfigService.mcpPath;
    const dirs = await FileService.listDirectories(mcpPath);

    for (const dirName of dirs) {
      const serverDir = path.join(mcpPath, dirName);
      const jsonFiles = await FileService.listFiles(serverDir, '.json');
      const hasInstructions = await FileService.existsAsync(path.join(serverDir, 'instructions.md'));

      const tools: McpToolData[] = [];
      for (const jsonFile of jsonFiles) {
        const schemaPath = path.join(serverDir, jsonFile);
        const toolName = jsonFile.replace('.json', '');

        // Tenta parsear a descrição do schema
        let description: string | undefined;
        try {
          const schema = await FileService.readJson<{ description?: string }>(schemaPath);
          description = schema?.description;
        } catch {
          // Ignora erros de parsing
        }

        tools.push({
          name: toolName,
          schemaPath,
          description
        });
      }

      this.servers.push({
        id: dirName,
        dirPath: serverDir,
        tools: tools.sort((a, b) => a.name.localeCompare(b.name)),
        hasInstructions
      });
    }
  }

  /**
   * Retorna o total de servidores carregados.
   */
  get totalServers(): number {
    return this.servers.length;
  }

  /**
   * Retorna o total de tools em todos os servidores.
   */
  get totalTools(): number {
    return this.servers.reduce((sum, s) => sum + s.tools.length, 0);
  }
}
