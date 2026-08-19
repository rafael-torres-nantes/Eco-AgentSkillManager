import * as vscode from 'vscode';
import * as path from 'path';
import { PluginData, PluginConfig, SkillData } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';
import { SkillParser } from '../services/SkillParser.js';

/**
 * Item da tree view de plugins.
 * Pode representar um plugin ou uma skill embutida no plugin.
 */
export class PluginTreeItem extends vscode.TreeItem {
  constructor(
    public readonly pluginData: PluginData | null,
    public readonly pluginSkillData: SkillData | null,
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'plugin' | 'pluginSkill' | 'pluginFile'
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  private setupItem(): void {
    switch (this.itemType) {
      case 'plugin':
        this.setupPluginItem();
        break;
      case 'pluginSkill':
        this.setupPluginSkillItem();
        break;
      case 'pluginFile':
        this.iconPath = new vscode.ThemeIcon('file');
        this.contextValue = 'pluginFile';
        break;
    }
  }

  private setupPluginItem(): void {
    if (!this.pluginData) {return;}

    const config = this.pluginData.config;
    this.iconPath = new vscode.ThemeIcon('extensions', new vscode.ThemeColor('charts.purple'));
    this.description = `v${config.version}`;
    this.contextValue = 'plugin';

    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### 🧩 ${config.name}\n\n`);
    tooltipMd.appendMarkdown(`**Version:** ${config.version}\n\n`);
    tooltipMd.appendMarkdown(`${config.description}\n\n`);
    if (config.author) {
      tooltipMd.appendMarkdown(`**Author:** ${config.author.name}\n\n`);
    }
    if (config.repository) {
      tooltipMd.appendMarkdown(`**Repo:** [${config.repository}](${config.repository})\n\n`);
    }
    if (config.license) {
      tooltipMd.appendMarkdown(`**License:** ${config.license}\n`);
    }
    tooltipMd.appendMarkdown(`\n---\n📁 \`${this.pluginData.dirPath}\``);
    this.tooltip = tooltipMd;
  }

  private setupPluginSkillItem(): void {
    if (!this.pluginSkillData) {return;}

    this.iconPath = new vscode.ThemeIcon('sparkle', new vscode.ThemeColor('charts.orange'));
    this.contextValue = 'pluginSkill';

    const desc = this.pluginSkillData.metadata.description.length > 60
      ? this.pluginSkillData.metadata.description.substring(0, 60) + '...'
      : this.pluginSkillData.metadata.description;
    this.description = desc;

    // Clicar abre o SKILL.md do plugin
    this.command = {
      command: 'vscode.open',
      title: 'Open SKILL.md',
      arguments: [vscode.Uri.file(this.pluginSkillData.skillFilePath)]
    };
  }
}

/**
 * TreeDataProvider para listar plugins e suas skills embutidas.
 */
export class PluginTreeProvider implements vscode.TreeDataProvider<PluginTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<PluginTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private plugins: PluginData[] = [];

  refresh(): void {
    this.plugins = [];
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: PluginTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: PluginTreeItem): Promise<PluginTreeItem[]> {
    if (!element) {
      return this.getPluginItems();
    }

    if (element.itemType === 'plugin' && element.pluginData) {
      return this.getPluginChildren(element.pluginData);
    }

    return [];
  }

  /**
   * Retorna os plugins como itens raiz.
   */
  private async getPluginItems(): Promise<PluginTreeItem[]> {
    await this.loadPlugins();

    return this.plugins.map(plugin => new PluginTreeItem(
      plugin,
      null,
      plugin.config.name,
      vscode.TreeItemCollapsibleState.Collapsed,
      'plugin'
    ));
  }

  /**
   * Retorna os filhos de um plugin (skills embutidas).
   */
  private getPluginChildren(plugin: PluginData): PluginTreeItem[] {
    return plugin.skills.map(skill => new PluginTreeItem(
      null,
      skill,
      skill.metadata.name,
      vscode.TreeItemCollapsibleState.None,
      'pluginSkill'
    ));
  }

  /**
   * Escaneia o diretório de plugins e carrega dados.
   */
  private async loadPlugins(): Promise<void> {
    if (this.plugins.length > 0) {
      return;
    }

    const pluginsPath = ConfigService.pluginsPath;
    const dirs = await FileService.listDirectories(pluginsPath);

    for (const dirName of dirs) {
      const pluginDir = path.join(pluginsPath, dirName);
      const configPath = path.join(pluginDir, 'plugin.json');

      if (!await FileService.existsAsync(configPath)) {
        continue;
      }

      const config = await FileService.readJson<PluginConfig>(configPath);
      if (!config) {continue;}

      // Escaneia skills do plugin
      const skillsDir = path.join(pluginDir, 'skills');
      const pluginSkills: SkillData[] = [];

      if (await FileService.existsAsync(skillsDir)) {
        const skillDirs = await FileService.listDirectories(skillsDir);

        for (const skillDirName of skillDirs) {
          const skillDir = path.join(skillsDir, skillDirName);
          const skillFilePath = path.join(skillDir, 'SKILL.md');

          if (!await FileService.existsAsync(skillFilePath)) {
            continue;
          }

          const content = await FileService.readText(skillFilePath);
          const metadata = content ? SkillParser.parseFrontmatter(content) : null;
          const subfolders = await FileService.listDirectories(skillDir);
          const rootFiles = await FileService.listFiles(skillDir);

          pluginSkills.push({
            id: skillDirName,
            metadata: metadata || { name: skillDirName, description: '' },
            dirPath: skillDir,
            skillFilePath,
            enabled: true,
            source: 'plugin',
            subfolders,
            rootFiles
          });
        }
      }

      this.plugins.push({
        id: dirName,
        dirPath: pluginDir,
        config,
        skills: pluginSkills
      });
    }
  }

  /**
   * Retorna o total de plugins carregados.
   */
  get totalPlugins(): number {
    return this.plugins.length;
  }
}
