import * as vscode from 'vscode';
import * as path from 'path';
import { McpServerData, McpToolData, Ecosystem } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';
import { IconService } from '../services/IconService.js';

/**
 * Item da tree view de servidores MCP.
 * Pode representar um ecossistema, um servidor MCP ou uma tool individual.
 */
export class McpTreeItem extends vscode.TreeItem {
  constructor(
    public readonly serverData: McpServerData | null,
    public readonly toolData: McpToolData | null,
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'ecosystem' | 'server' | 'tool' | 'instructions',
    public readonly ecosystem?: Ecosystem
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  private setupItem(): void {
    switch (this.itemType) {
      case 'ecosystem':
        this.iconPath = this.ecosystem === 'claude' 
          ? new vscode.ThemeIcon('hub') 
          : new vscode.ThemeIcon('sparkle');
        this.contextValue = 'ecosystem';
        break;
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

    this.iconPath = IconService.get('mcp');

    const docsBadge = this.serverData.hasInstructions ? ' · 📄 docs' : '';
    if (this.serverData.ecosystem === 'gemini') {
      this.description = `${this.serverData.tools.length} tools${docsBadge}`;
    } else {
      this.description = `Claude Config${docsBadge}`;
    }

    this.contextValue = `mcpServer;${this.serverData.ecosystem}`;

    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### 🔌 ${this.serverData.id}\n\n`);
    if (this.serverData.ecosystem === 'gemini') {
      tooltipMd.appendMarkdown(`**Tools:** ${this.serverData.tools.length}\n\n`);
    } else {
      tooltipMd.appendMarkdown(`**Command:** \`${this.serverData.dirPath}\`\n\n`);
    }
    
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
      return this.getRootEcosystems();
    }

    if (element.itemType === 'ecosystem' && element.ecosystem) {
      return this.getServersForEcosystem(element.ecosystem);
    }

    if (element.itemType === 'server' && element.serverData) {
      return this.getServerChildren(element.serverData);
    }

    return [];
  }

  private async getRootEcosystems(): Promise<McpTreeItem[]> {
    await this.loadServers();
    const ecosystems: McpTreeItem[] = [];

    ecosystems.push(new McpTreeItem(
      null, null,
      '🤖 Claude Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      'claude'
    ));

    ecosystems.push(new McpTreeItem(
      null, null,
      '🌌 Gemini Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      'gemini'
    ));

    return ecosystems;
  }

  private getServersForEcosystem(ecosystem: Ecosystem): McpTreeItem[] {
    return this.servers
      .filter(s => s.ecosystem === ecosystem)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(server => new McpTreeItem(
        server,
        null,
        server.id,
        vscode.TreeItemCollapsibleState.Collapsed,
        'server',
        ecosystem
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
        'instructions',
        server.ecosystem
      ));
    }

    // Tools
    for (const tool of server.tools) {
      children.push(new McpTreeItem(
        null,
        tool,
        tool.name,
        vscode.TreeItemCollapsibleState.None,
        'tool',
        server.ecosystem
      ));
    }

    return children;
  }

  /**
   * Carrega os servidores de ambos os ecossistemas.
   */
  async loadServers(): Promise<void> {
    if (this.servers.length > 0) {
      return;
    }

    // Troca a lista inteira no fim: refresh ou outra carga no meio não a deixa pela metade nem em dobro.
    const lista: McpServerData[] = [];
    await this.loadGeminiServers(lista);
    await this.loadClaudeServers(lista);
    this.servers = lista;
  }

  private async loadGeminiServers(lista: McpServerData[]): Promise<void> {
    const mcpPath = ConfigService.geminiMcpPath;
    
    if (!(await FileService.existsAsync(mcpPath))) {
      return;
    }

    const dirs = await FileService.listDirectories(mcpPath);

    for (const dirName of dirs) {
      const serverDir = path.join(mcpPath, dirName);
      const jsonFiles = await FileService.listFiles(serverDir, '.json');
      const hasInstructions = await FileService.existsAsync(path.join(serverDir, 'instructions.md'));

      const tools: McpToolData[] = [];
      for (const jsonFile of jsonFiles) {
        const schemaPath = path.join(serverDir, jsonFile);
        const toolName = jsonFile.replace('.json', '');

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

      lista.push({
        id: dirName,
        ecosystem: 'gemini',
        dirPath: serverDir,
        tools: tools.sort((a, b) => a.name.localeCompare(b.name)),
        hasInstructions
      });
    }
  }

  private async loadClaudeServers(lista: McpServerData[]): Promise<void> {
    const claudeMcpConfigPath = ConfigService.claudeMcpConfigPath;

    if (!(await FileService.existsAsync(claudeMcpConfigPath))) {
      return;
    }

    try {
      const claudeConfig = await FileService.readJson<{ mcpServers?: Record<string, any> }>(claudeMcpConfigPath);
      const mcpServers = claudeConfig?.mcpServers;

      if (mcpServers) {
        for (const [serverName, config] of Object.entries(mcpServers)) {
          let dirPath = 'Unknown Command';
          if (config.command) {
            dirPath = `${config.command} ${(config.args || []).join(' ')}`;
          }

          lista.push({
            id: serverName,
            ecosystem: 'claude',
            dirPath,
            tools: [], // Claude doesn't store tools locally in this format
            hasInstructions: false
          });
        }
      }
    } catch (e) {
      console.error('Failed to parse Claude MCP config:', e);
    }
  }

  get totalServers(): number {
    return this.servers.length;
  }

  get totalTools(): number {
    return this.servers.reduce((sum, s) => sum + s.tools.length, 0);
  }
}
