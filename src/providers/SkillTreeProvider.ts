import * as vscode from 'vscode';
import * as path from 'path';
import { SkillData, SkillSource } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';
import { SkillParser } from '../services/SkillParser.js';

/**
 * Item da tree view de skills.
 * Pode representar uma skill (raiz), um subdiretório, ou um arquivo.
 */
export class SkillTreeItem extends vscode.TreeItem {
  constructor(
    public readonly skillData: SkillData | null,
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'skill' | 'folder' | 'file' | 'category',
    public readonly filePath?: string
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  private setupItem(): void {
    switch (this.itemType) {
      case 'category':
        this.iconPath = new vscode.ThemeIcon('library');
        this.contextValue = 'category';
        break;

      case 'skill':
        if (!this.skillData) {break;}
        this.setupSkillItem(this.skillData);
        break;

      case 'folder':
        this.iconPath = new vscode.ThemeIcon('folder');
        this.contextValue = 'skillFolder';
        break;

      case 'file':
        this.setupFileItem();
        break;
    }
  }

  private setupSkillItem(data: SkillData): void {
    // Descrição curta ao lado do nome
    const descPreview = data.metadata.description.length > 60
      ? data.metadata.description.substring(0, 60) + '...'
      : data.metadata.description;
    this.description = descPreview;

    // Tooltip rico com Markdown
    const statusEmoji = data.enabled ? '✅ Ativa' : '⛔ Desativada';
    const sourceLabel = data.source === 'builtin' ? '🔧 Builtin' : data.source === 'plugin' ? '🧩 Plugin' : '👤 User';
    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### ${data.metadata.name}\n\n`);
    tooltipMd.appendMarkdown(`**Status:** ${statusEmoji}\n\n`);
    tooltipMd.appendMarkdown(`**Fonte:** ${sourceLabel}\n\n`);
    tooltipMd.appendMarkdown(`${data.metadata.description}\n\n`);
    if (data.metadata.allowedTools) {
      tooltipMd.appendMarkdown(`**Tools:** \`${data.metadata.allowedTools}\`\n`);
    }
    tooltipMd.appendMarkdown(`\n---\n📁 \`${data.dirPath}\``);
    this.tooltip = tooltipMd;

    // Ícone baseado no status
    if (data.enabled) {
      this.iconPath = new vscode.ThemeIcon('sparkle', new vscode.ThemeColor('charts.green'));
    } else {
      this.iconPath = new vscode.ThemeIcon('circle-slash', new vscode.ThemeColor('charts.red'));
    }

    // ContextValue para menus — inclui source e status
    const statusFlag = data.enabled ? 'enabled' : 'disabled';
    this.contextValue = `skill;${data.source};${statusFlag}`;

    // Clicar abre o SKILL.md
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

    // Clicar abre o arquivo
    this.command = {
      command: 'vscode.open',
      title: 'Open File',
      arguments: [vscode.Uri.file(this.filePath)]
    };
  }
}

/**
 * TreeDataProvider para listar todas as skills do ecossistema.
 * Organiza em categorias: User Skills, Builtin Skills, Plugin Skills.
 */
export class SkillTreeProvider implements vscode.TreeDataProvider<SkillTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<SkillTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private skills: SkillData[] = [];

  refresh(): void {
    this.skills = [];
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: SkillTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: SkillTreeItem): Promise<SkillTreeItem[]> {
    if (!element) {
      return this.getRootCategories();
    }

    if (element.itemType === 'category') {
      return this.getSkillsForCategory(element.label as string);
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
   * Retorna as categorias raiz: User Skills, Builtin Skills.
   */
  private async getRootCategories(): Promise<SkillTreeItem[]> {
    await this.loadAllSkills();

    const categories: SkillTreeItem[] = [];

    const userSkills = this.skills.filter(s => s.source === 'user');
    if (userSkills.length > 0) {
      const item = new SkillTreeItem(
        null,
        `User Skills (${userSkills.length})`,
        vscode.TreeItemCollapsibleState.Expanded,
        'category'
      );
      categories.push(item);
    }

    if (ConfigService.showBuiltinSkills) {
      const builtinSkills = this.skills.filter(s => s.source === 'builtin');
      if (builtinSkills.length > 0) {
        const item = new SkillTreeItem(
          null,
          `Builtin Skills (${builtinSkills.length})`,
          vscode.TreeItemCollapsibleState.Collapsed,
          'category'
        );
        categories.push(item);
      }
    }

    return categories;
  }

  /**
   * Retorna os items de skill para uma categoria.
   */
  private getSkillsForCategory(categoryLabel: string): SkillTreeItem[] {
    let source: SkillSource = 'user';
    if (categoryLabel.startsWith('Builtin')) {
      source = 'builtin';
    }

    return this.skills
      .filter(s => s.source === source)
      .sort((a, b) => a.metadata.name.localeCompare(b.metadata.name))
      .map(skill => new SkillTreeItem(
        skill,
        skill.metadata.name,
        vscode.TreeItemCollapsibleState.Collapsed,
        'skill',
        skill.dirPath
      ));
  }

  /**
   * Retorna os filhos de uma skill (subpastas e arquivos).
   */
  private async getSkillChildren(data: SkillData): Promise<SkillTreeItem[]> {
    const children: SkillTreeItem[] = [];

    // Subpastas primeiro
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

    // Arquivos na raiz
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

  /**
   * Retorna os arquivos dentro de uma subpasta da skill.
   */
  private async getFolderChildren(folderPath: string): Promise<SkillTreeItem[]> {
    const children: SkillTreeItem[] = [];

    // Subdiretórios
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

    // Arquivos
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

  /**
   * Carrega todas as skills de todas as fontes.
   */
  private async loadAllSkills(): Promise<void> {
    if (this.skills.length > 0) {
      return;
    }

    // User skills
    const userSkills = await this.scanSkillsDirectory(ConfigService.skillsPath, 'user');
    this.skills.push(...userSkills);

    // Builtin skills
    if (ConfigService.showBuiltinSkills) {
      const builtinSkills = await this.scanSkillsDirectory(ConfigService.builtinSkillsPath, 'builtin');
      this.skills.push(...builtinSkills);
    }
  }

  /**
   * Escaneia um diretório de skills e retorna os dados parseados.
   */
  private async scanSkillsDirectory(dirPath: string, source: SkillSource): Promise<SkillData[]> {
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

      // Parseia frontmatter
      const content = await FileService.readText(actualPath);
      const metadata = content ? SkillParser.parseFrontmatter(content) : null;

      // Lista subpastas e arquivos
      const subfolders = await FileService.listDirectories(skillDir);
      const rootFiles = await FileService.listFiles(skillDir);

      results.push({
        id: dirName,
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

  /**
   * Retorna o total de skills carregadas.
   */
  get totalSkills(): number {
    return this.skills.length;
  }

  /**
   * Busca uma skill pelo ID.
   */
  findSkillById(id: string): SkillData | undefined {
    return this.skills.find(s => s.id === id);
  }
}
