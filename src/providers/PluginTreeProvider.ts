import * as vscode from 'vscode';
import * as path from 'path';
import { PluginData, PluginConfig, SkillData, Ecosystem } from '../models/types.js';
import { ConfigService } from '../services/ConfigService.js';
import { FileService } from '../services/FileService.js';
import { SkillParser } from '../services/SkillParser.js';
import { IconService } from '../services/IconService.js';

/**
 * Item da tree view de plugins.
 * Pode representar um ecossistema, um plugin ou uma skill embutida no plugin.
 */
export class PluginTreeItem extends vscode.TreeItem {
  constructor(
    public readonly pluginData: PluginData | null,
    public readonly pluginSkillData: SkillData | null,
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: 'ecosystem' | 'plugin' | 'pluginSkill' | 'pluginFile',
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
    this.iconPath = IconService.get('plugin');
    const skillCount = this.pluginData.skills.length;
    this.description = `v${config.version}${skillCount > 0 ? ` · ${skillCount} skills` : ''}`;
    this.contextValue = `plugin;${this.pluginData.ecosystem}`;

    const tooltipMd = new vscode.MarkdownString();
    tooltipMd.appendMarkdown(`### 🧩 ${config.name}\n\n`);
    tooltipMd.appendMarkdown(`**Version:** ${config.version}\n\n`);
    if (config.description) {
      tooltipMd.appendMarkdown(`${config.description}\n\n`);
    }
    if (config.author?.name) {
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

    this.iconPath = IconService.get('skill-active');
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
      return this.getRootEcosystems();
    }

    if (element.itemType === 'ecosystem' && element.ecosystem) {
      return this.getPluginsForEcosystem(element.ecosystem);
    }

    if (element.itemType === 'plugin' && element.pluginData) {
      return this.getPluginChildren(element.pluginData);
    }

    return [];
  }

  private async getRootEcosystems(): Promise<PluginTreeItem[]> {
    await this.loadPlugins();
    const ecosystems: PluginTreeItem[] = [];

    ecosystems.push(new PluginTreeItem(
      null, null,
      '🤖 Claude Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      'claude'
    ));

    ecosystems.push(new PluginTreeItem(
      null, null,
      '🌌 Gemini Ecosystem',
      vscode.TreeItemCollapsibleState.Expanded,
      'ecosystem',
      'gemini'
    ));

    return ecosystems;
  }

  private getPluginsForEcosystem(ecosystem: Ecosystem): PluginTreeItem[] {
    return this.plugins
      .filter(p => p.ecosystem === ecosystem)
      .sort((a, b) => a.config.name.localeCompare(b.config.name))
      .map(plugin => new PluginTreeItem(
        plugin,
        null,
        plugin.config.name,
        plugin.skills.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
        'plugin',
        ecosystem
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
      'pluginSkill',
      plugin.ecosystem
    ));
  }

  /**
   * Carrega dados dos plugins de ambos ecossistemas.
   */
  async loadPlugins(): Promise<void> {
    if (this.plugins.length > 0) {
      return;
    }

    // Troca a lista inteira no fim: refresh ou outra carga no meio não a deixa pela metade nem em dobro.
    const lista: PluginData[] = [];
    await this.loadGeminiPlugins(lista);
    await this.loadClaudePlugins(lista);
    this.plugins = lista;
  }

  private async loadGeminiPlugins(lista: PluginData[]): Promise<void> {
    const pluginsPath = ConfigService.geminiPluginsPath;
    
    if (!(await FileService.existsAsync(pluginsPath))) {
      return;
    }
    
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
            ecosystem: 'gemini',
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

      pluginSkills.sort((a, b) => a.metadata.name.localeCompare(b.metadata.name));

      lista.push({
        id: dirName,
        ecosystem: 'gemini',
        dirPath: pluginDir,
        config,
        skills: pluginSkills
      });
    }
  }

  private async loadClaudePlugins(lista: PluginData[]): Promise<void> {
    const claudePluginsConfigPath = ConfigService.claudePluginsConfigPath;

    if (!(await FileService.existsAsync(claudePluginsConfigPath))) {
      return;
    }

    try {
      const installedPlugins = await FileService.readJson<{ plugins?: Record<string, any[]> }>(claudePluginsConfigPath);
      if (!installedPlugins?.plugins) {
        return;
      }

      for (const [pluginKey, instances] of Object.entries(installedPlugins.plugins)) {
        if (!instances || instances.length === 0) continue;
        
        const instance = instances[0];
        const [pluginName, registry] = pluginKey.split('@');

        const pluginDir = instance.installPath;

        // Claude plugins also have 'skills' inside them
        const pluginSkills: SkillData[] = [];
        const skillsDir = path.join(pluginDir, 'skills');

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
              ecosystem: 'claude',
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

        pluginSkills.sort((a, b) => a.metadata.name.localeCompare(b.metadata.name));

        lista.push({
          id: pluginKey,
          ecosystem: 'claude',
          dirPath: pluginDir,
          config: {
            name: pluginName,
            version: instance.version || 'unknown',
            description: `Registry: ${registry}`
          },
          skills: pluginSkills
        });
      }
    } catch (e) {
      console.error('Failed to parse Claude plugins config:', e);
    }
  }

  get totalPlugins(): number {
    return this.plugins.length;
  }
}
