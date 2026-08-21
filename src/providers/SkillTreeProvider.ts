import * as vscode from 'vscode';
import * as path from 'path';
import { SkillData, SkillSource, Ecosystem } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';
import { SkillParser } from '../services/SkillParser.js';
import { IconService } from '../services/IconService.js';

/**
 * Item da tree view de skills.
 * Pode representar um ecossistema, uma categoria, uma skill (raiz), subdiretório, ou arquivo.
 */
export class SkillTreeItem extends vscode.TreeItem {
  constructor(
    public readonly skillData: SkillData | null,
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'ecosystem' | 'category' | 'skill' | 'folder' | 'file' | 'command',
    public readonly filePath?: string,
    public readonly ecosystem?: Ecosystem
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  /** Reaplica ícone/tooltip/description sem esperar o refresh completo do provider (feedback otimista de toggle). */
  public refreshVisual(): void {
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

      case 'category':
        this.iconPath = new vscode.ThemeIcon('library');
        this.contextValue = 'category';
        break;

      case 'skill':
        if (!this.skillData) { break; }
        this.setupSkillItem(this.skillData);
        break;

      case 'folder':
        this.iconPath = new vscode.ThemeIcon('folder');
        this.contextValue = 'skillFolder';
        break;

      case 'file':
        this.setupFileItem();
        break;

      case 'command':
        this.iconPath = this.ecosystem === 'claude' 
          ? new vscode.ThemeIcon('terminal-bash', new vscode.ThemeColor('charts.orange')) 
          : new vscode.ThemeIcon('terminal', new vscode.ThemeColor('charts.blue'));
        this.command = {
          command: this.ecosystem === 'claude' ? 'agentSkillManager.runClaude' : 'agentSkillManager.runAgy',
          title: 'Launch Agent'
        };
        this.contextValue = 'launcher';
        break;
    }
  }

  private setupSkillItem(data: SkillData): void {
    const isEnabled = data.enabled;
    const isBuiltin = data.source === 'builtin';
    const isPlugin = data.source === 'plugin';

    this.checkboxState = isEnabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;

    this.iconPath = isEnabled
      ? IconService.get('skill-active')
      : IconService.get('skill-disabled');

    const descPreview = data.metadata.description.length > 60
      ? data.metadata.description.substring(0, 60) + '...'
      : data.metadata.description;

    const fileCount = data.subfolders.length + data.rootFiles.length;
    const badge = fileCount > 0 ? `(${fileCount}) ` : '';
    this.description = `${badge}${descPreview}`;

    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### ${isBuiltin ? '🛠️' : isPlugin ? '🧩' : '✨'} ${data.metadata.name}\n\n`);
    tooltipMd.appendMarkdown(`${data.metadata.description}\n\n`);
    tooltipMd.appendMarkdown(`**Status:** ${isEnabled ? '✅ Ativa' : '⛔ Desativada'}\n`);
    tooltipMd.appendMarkdown(`**Source:** ${data.source}\n`);
    tooltipMd.appendMarkdown(`**Ecosystem:** ${data.ecosystem}\n`);
    tooltipMd.appendMarkdown(`**Arquivos:** ${fileCount}\n`);
    if (data.metadata.allowedTools) {
      tooltipMd.appendMarkdown(`**Tools:** \`${data.metadata.allowedTools}\`\n`);
    }
    tooltipMd.appendMarkdown(`\n---\n📁 \`${data.dirPath}\``);
    this.tooltip = tooltipMd;

    const statusFlag = data.enabled ? 'enabled' : 'disabled';
    // Adicionamos o ecosystem no contextValue para usar nos comandos (ex: toggle)
    this.contextValue = `skill;${data.ecosystem};${data.source};${statusFlag}`;

    if (data.skillFilePath) {
      this.command = {
        command: 'agentSkillManager.openSkillFile',
        title: 'Open SKILL.md',
        arguments: [this]
      };
    }
  }

  private setupFileItem(): void {
    if (!this.filePath) {
      this.iconPath = new vscode.ThemeIcon('file');
      this.contextValue = 'skillFile';
      return;
    }

    const ext = path.extname(this.filePath).toLowerCase();
    switch (ext) {
      case '.md':
        this.iconPath = new vscode.ThemeIcon('markdown');
        break;
      case '.json':
        this.iconPath = new vscode.ThemeIcon('json');
        break;
      case '.ts':
      case '.js':
        this.iconPath = new vscode.ThemeIcon('symbol-method');
        break;
      case '.py':
        this.iconPath = new vscode.ThemeIcon('symbol-misc');
        break;
      default:
        this.iconPath = new vscode.ThemeIcon('file');
    }

    this.contextValue = 'skillFile';

    this.command = {
      command: 'vscode.open',
      title: 'Open File',
      arguments: [vscode.Uri.file(this.filePath)]
    };
  }
}

/**
 * TreeDataProvider para listar skills de Claude e Gemini.
 */
export class SkillTreeProvider implements vscode.TreeDataProvider<SkillTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<SkillTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private skills: SkillData[] = [];
  private isRefreshing: boolean = false;
  private refreshTimeout: NodeJS.Timeout | null = null;

  refresh(): void {
    if (this.refreshTimeout) {
      clearTimeout(this.refreshTimeout);
    }
    this.refreshTimeout = setTimeout(() => {
      this.skills = [];
      this._onDidChangeTreeData.fire();
    }, 100);
  }

  /** Dispara um repaint granular de um único item, sem invalidar o cache (feedback otimista). */
  notifyItemChanged(item: SkillTreeItem): void {
    this._onDidChangeTreeData.fire(item);
  }

  getTreeItem(element: SkillTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: SkillTreeItem): Promise<SkillTreeItem[]> {
    if (!element) {
      return this.getRootEcosystems();
    }

    if (element.itemType === 'category' && !element.ecosystem) {
      // This is the Launchers root node
      return this.getCategoriesForEcosystem(undefined);
    }

    if (element.itemType === 'ecosystem' && element.ecosystem) {
      return this.getCategoriesForEcosystem(element.ecosystem);
    }

    if (element.itemType === 'category' && element.ecosystem) {
      return this.getSkillsForCategory(element.label as string, element.ecosystem);
    }

    if (element.itemType === 'skill' && element.skillData) {
      return this.getSkillChildren(element.skillData);
    }

    if (element.itemType === 'folder' && element.filePath) {
      return this.getFolderChildren(element.filePath);
    }

    return [];
  }

  /**
   * Retorna as raízes da TreeView.
   */
  private async getRootEcosystems(): Promise<SkillTreeItem[]> {
    await this.loadAllSkills();
    const roots: SkillTreeItem[] = [];

    // 1. Launchers Root (Fixes horizontal alignment by providing a parent with a twistie)
    roots.push(new SkillTreeItem(
      null,
      '🚀 Launchers',
      vscode.TreeItemCollapsibleState.Expanded,
      'category',
      undefined,
      undefined
    ));

    // 2. Claude Ecosystem
    const claudeItem = new SkillTreeItem(
      null,
      '🤖 Claude Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      undefined,
      'claude'
    );
    claudeItem.iconPath = new vscode.ThemeIcon('hub', new vscode.ThemeColor('charts.orange'));
    roots.push(claudeItem);

    // 3. Gemini Ecosystem
    const geminiItem = new SkillTreeItem(
      null,
      '🌌 Gemini Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      undefined,
      'gemini'
    );
    geminiItem.iconPath = new vscode.ThemeIcon('sparkle', new vscode.ThemeColor('charts.blue'));
    roots.push(geminiItem);

    return roots;
  }

  /**
   * Retorna as categorias para o ecossistema ou launchers.
   */
  private getCategoriesForEcosystem(ecosystem?: Ecosystem): SkillTreeItem[] {
    const categories: SkillTreeItem[] = [];

    if (!ecosystem) {
      // It's the Launchers root
      categories.push(new SkillTreeItem(
        null, 'Claude Code', vscode.TreeItemCollapsibleState.None, 'command', undefined, 'claude'
      ));
      categories.push(new SkillTreeItem(
        null, 'Antigravity', vscode.TreeItemCollapsibleState.None, 'command', undefined, 'gemini'
      ));
      return categories;
    }

    const ecoSkills = this.skills.filter(s => s.ecosystem === ecosystem);
    
    const userSkills = ecoSkills.filter(s => s.source === 'user');
    categories.push(new SkillTreeItem(
      null,
      `User Skills (${userSkills.length})`,
      vscode.TreeItemCollapsibleState.Expanded,
      'category',
      undefined,
      ecosystem
    ));

    if (ecosystem === 'gemini' && ConfigService.showBuiltinSkills) {
      const builtinSkills = ecoSkills.filter(s => s.source === 'builtin');
      if (builtinSkills.length > 0) {
        categories.push(new SkillTreeItem(
          null,
          `Builtin Skills (${builtinSkills.length})`,
          vscode.TreeItemCollapsibleState.Collapsed,
          'category',
          undefined,
          ecosystem
        ));
      }
    }

    return categories;
  }

  /**
   * Retorna as skills de uma categoria específica de um ecossistema.
   */
  private getSkillsForCategory(categoryLabel: string, ecosystem: Ecosystem): SkillTreeItem[] {
    let source: SkillSource = 'user';
    if (categoryLabel.startsWith('Builtin')) {
      source = 'builtin';
    }

    return this.skills
      .filter(s => s.ecosystem === ecosystem && s.source === source)
      .sort((a, b) => a.metadata.name.localeCompare(b.metadata.name))
      .map(skill => new SkillTreeItem(
        skill,
        skill.metadata.name,
        vscode.TreeItemCollapsibleState.Collapsed,
        'skill',
        skill.dirPath,
        ecosystem
      ));
  }

  private async getSkillChildren(data: SkillData): Promise<SkillTreeItem[]> {
    const children: SkillTreeItem[] = [];

    for (const folder of data.subfolders) {
      const folderPath = path.join(data.dirPath, folder);
      children.push(new SkillTreeItem(
        null,
        folder,
        vscode.TreeItemCollapsibleState.Collapsed,
        'folder',
        folderPath
      ));
    }

    for (const file of data.rootFiles) {
      const filePath = path.join(data.dirPath, file);
      children.push(new SkillTreeItem(
        null,
        file,
        vscode.TreeItemCollapsibleState.None,
        'file',
        filePath
      ));
    }

    return children;
  }

  private async getFolderChildren(folderPath: string): Promise<SkillTreeItem[]> {
    const children: SkillTreeItem[] = [];

    const dirs = await FileService.listDirectories(folderPath);
    for (const dir of dirs) {
      const fullPath = path.join(folderPath, dir);
      children.push(new SkillTreeItem(
        null,
        dir,
        vscode.TreeItemCollapsibleState.Collapsed,
        'folder',
        fullPath
      ));
    }

    const files = await FileService.listFiles(folderPath);
    for (const file of files) {
      const fullPath = path.join(folderPath, file);
      children.push(new SkillTreeItem(
        null,
        file,
        vscode.TreeItemCollapsibleState.None,
        'file',
        fullPath
      ));
    }

    return children;
  }

  private loadPromise: Promise<void> | null = null;

  private async loadAllSkills(): Promise<void> {
    if (this.skills.length > 0) {
      return;
    }
    
    if (this.loadPromise) {
      return this.loadPromise;
    }

    this.loadPromise = (async () => {
      // 1. Carrega Claude Skills
      const claudeUserSkills = await this.scanSkillsDirectory(ConfigService.claudeSkillsPath, 'user', 'claude');
      this.skills.push(...claudeUserSkills);

      // 2. Carrega Gemini Skills
      const geminiUserSkills = await this.scanSkillsDirectory(ConfigService.geminiSkillsPath, 'user', 'gemini');
      this.skills.push(...geminiUserSkills);

      if (ConfigService.showBuiltinSkills) {
        const geminiBuiltin = await this.scanSkillsDirectory(ConfigService.geminiBuiltinSkillsPath, 'builtin', 'gemini');
        this.skills.push(...geminiBuiltin);
      }
      
      this.loadPromise = null;
    })();

    return this.loadPromise;
  }

  private async scanSkillsDirectory(dirPath: string, source: SkillSource, ecosystem: Ecosystem): Promise<SkillData[]> {
    const results: SkillData[] = [];
    const dirs = await FileService.listDirectories(dirPath);

    for (const dirName of dirs) {
      const skillDir = path.join(dirPath, dirName);
      const skillFilePath = path.join(skillDir, 'SKILL.md');
      const disabledPath = path.join(skillDir, 'SKILL.md.disabled');

      const hasSkillFile = await FileService.existsAsync(skillFilePath);
      const hasDisabledFile = await FileService.existsAsync(disabledPath);

      if (!hasSkillFile && !hasDisabledFile) {
        continue;
      }

      const enabled = hasSkillFile;
      const actualPath = enabled ? skillFilePath : disabledPath;

      const content = await FileService.readText(actualPath);
      const metadata = content ? SkillParser.parseFrontmatter(content) : null;

      const subfolders = await FileService.listDirectories(skillDir);
      const rootFiles = await FileService.listFiles(skillDir);

      results.push({
        id: dirName,
        ecosystem,
        metadata: metadata || { name: dirName, description: '' },
        dirPath: skillDir,
        skillFilePath: actualPath,
        enabled,
        source,
        subfolders,
        rootFiles
      });
    }

    return results;
  }

  get totalSkills(): number {
    return this.skills.length;
  }

  findSkillById(id: string): SkillData | undefined {
    return this.skills.find(s => s.id === id);
  }
}
