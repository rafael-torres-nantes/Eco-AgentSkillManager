import * as vscode from 'vscode';
import * as path from 'path';
import { SkillTreeProvider, SkillTreeItem } from './providers/SkillTreeProvider.js';
import { McpTreeProvider, McpTreeItem } from './providers/McpTreeProvider.js';
import { PluginTreeProvider, PluginTreeItem } from './providers/PluginTreeProvider.js';
import { ConfigService } from './services/ConfigService.js';
import { FileService } from './services/FileService.js';
import { SkillParser } from './services/SkillParser.js';

/**
 * Ponto de entrada da extensão Agent Skill Manager.
 * Registra providers, comandos, watchers e status bar.
 */
export function activate(context: vscode.ExtensionContext) {

  // ============================================================
  // 1. Inicializa os TreeDataProviders
  // ============================================================

  const skillProvider = new SkillTreeProvider();
  const mcpProvider = new McpTreeProvider();
  const pluginProvider = new PluginTreeProvider();

  // Registra tree views com opções avançadas
  const skillTreeView = vscode.window.createTreeView('skillsTreeView', {
    treeDataProvider: skillProvider,
    showCollapseAll: true
  });

  const mcpTreeView = vscode.window.createTreeView('mcpTreeView', {
    treeDataProvider: mcpProvider,
    showCollapseAll: true
  });

  const pluginTreeView = vscode.window.createTreeView('pluginsTreeView', {
    treeDataProvider: pluginProvider,
    showCollapseAll: true
  });

  // ============================================================
  // 2. Status Bar
  // ============================================================

  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    50
  );
  statusBarItem.command = 'agentSkillManager.openDashboard';
  statusBarItem.tooltip = 'Agent Skill Manager — Click to open dashboard';
  updateStatusBar(statusBarItem, skillProvider, mcpProvider, pluginProvider);
  statusBarItem.show();

  // ============================================================
  // 3. Registra Comandos
  // ============================================================

  // --- Refresh ---
  const refreshAllCmd = vscode.commands.registerCommand('agentSkillManager.refreshAll', () => {
    skillProvider.refresh();
    mcpProvider.refresh();
    pluginProvider.refresh();
    // Atualiza status bar após um delay para dar tempo dos providers carregarem
    setTimeout(() => updateStatusBar(statusBarItem, skillProvider, mcpProvider, pluginProvider), 500);
    vscode.window.showInformationMessage('Agent Skill Manager: All views refreshed');
  });

  const refreshSkillsCmd = vscode.commands.registerCommand('agentSkillManager.refreshSkills', () => {
    skillProvider.refresh();
    setTimeout(() => updateStatusBar(statusBarItem, skillProvider, mcpProvider, pluginProvider), 500);
  });

  const refreshMcpsCmd = vscode.commands.registerCommand('agentSkillManager.refreshMcps', () => {
    mcpProvider.refresh();
    setTimeout(() => updateStatusBar(statusBarItem, skillProvider, mcpProvider, pluginProvider), 500);
  });

  const refreshPluginsCmd = vscode.commands.registerCommand('agentSkillManager.refreshPlugins', () => {
    pluginProvider.refresh();
    setTimeout(() => updateStatusBar(statusBarItem, skillProvider, mcpProvider, pluginProvider), 500);
  });

  // --- Open Skill File ---
  const openSkillFileCmd = vscode.commands.registerCommand(
    'agentSkillManager.openSkillFile',
    async (item?: SkillTreeItem) => {
      if (item?.skillData?.skillFilePath) {
        const doc = await vscode.workspace.openTextDocument(item.skillData.skillFilePath);
        await vscode.window.showTextDocument(doc);
      }
    }
  );

  // --- Toggle Skill ---
  const toggleSkillCmd = vscode.commands.registerCommand(
    'agentSkillManager.toggleSkill',
    async (item?: SkillTreeItem) => {
      if (!item?.skillData) {return;}

      const data = item.skillData;
      const skillDir = data.dirPath;
      const enabledPath = path.join(skillDir, 'SKILL.md');
      const disabledPath = path.join(skillDir, 'SKILL.md.disabled');

      try {
        if (data.enabled) {
          // Desativar: renomeia SKILL.md → SKILL.md.disabled
          await FileService.rename(enabledPath, disabledPath);
          vscode.window.showInformationMessage(`Skill "${data.metadata.name}" desativada`);
        } else {
          // Ativar: renomeia SKILL.md.disabled → SKILL.md
          await FileService.rename(disabledPath, enabledPath);
          vscode.window.showInformationMessage(`Skill "${data.metadata.name}" ativada`);
        }
        skillProvider.refresh();
      } catch (err) {
        vscode.window.showErrorMessage(`Erro ao alternar skill: ${err}`);
      }
    }
  );

  // --- Create Skill ---
  const createSkillCmd = vscode.commands.registerCommand(
    'agentSkillManager.createSkill',
    async () => {
      const name = await vscode.window.showInputBox({
        prompt: 'Nome da nova skill (slug, ex: my-skill)',
        placeHolder: 'my-new-skill',
        validateInput: (value) => {
          if (!value || value.trim().length === 0) {
            return 'Nome obrigatório';
          }
          if (!/^[a-z0-9][a-z0-9._-]*$/.test(value)) {
            return 'Use apenas letras minúsculas, números, hífens e pontos';
          }
          return undefined;
        }
      });

      if (!name) {return;}

      const description = await vscode.window.showInputBox({
        prompt: 'Descrição da skill (quando ela deve ser ativada)',
        placeHolder: 'Use quando o usuário pedir para...'
      });

      if (!description) {return;}

      const skillDir = path.join(ConfigService.skillsPath, name);
      const skillFilePath = path.join(skillDir, 'SKILL.md');

      try {
        if (await FileService.existsAsync(skillDir)) {
          vscode.window.showWarningMessage(`Já existe uma skill com o nome "${name}"`);
          return;
        }

        await FileService.createDirectory(skillDir);
        const template = SkillParser.generateSkillTemplate(name, description);
        await FileService.writeText(skillFilePath, template);

        skillProvider.refresh();
        vscode.window.showInformationMessage(`Skill "${name}" criada com sucesso`);

        // Abre o SKILL.md recém-criado
        const doc = await vscode.workspace.openTextDocument(skillFilePath);
        await vscode.window.showTextDocument(doc);
      } catch (err) {
        vscode.window.showErrorMessage(`Erro ao criar skill: ${err}`);
      }
    }
  );

  // --- Delete Skill ---
  const deleteSkillCmd = vscode.commands.registerCommand(
    'agentSkillManager.deleteSkill',
    async (item?: SkillTreeItem) => {
      if (!item?.skillData) {return;}

      const data = item.skillData;
      const confirm = await vscode.window.showWarningMessage(
        `Tem certeza que deseja deletar a skill "${data.metadata.name}"?\n\nIsto removerá toda a pasta: ${data.dirPath}`,
        { modal: true },
        'Sim, deletar'
      );

      if (confirm !== 'Sim, deletar') {return;}

      try {
        await FileService.delete(data.dirPath);
        skillProvider.refresh();
        vscode.window.showInformationMessage(`Skill "${data.metadata.name}" deletada`);
      } catch (err) {
        vscode.window.showErrorMessage(`Erro ao deletar skill: ${err}`);
      }
    }
  );

  // --- Reveal in Explorer ---
  const revealCmd = vscode.commands.registerCommand(
    'agentSkillManager.revealInExplorer',
    async (item?: SkillTreeItem | McpTreeItem | PluginTreeItem) => {
      let dirPath: string | undefined;

      if (item instanceof SkillTreeItem && item.skillData) {
        dirPath = item.skillData.dirPath;
      } else if (item instanceof McpTreeItem && item.serverData) {
        dirPath = item.serverData.dirPath;
      } else if (item instanceof PluginTreeItem && item.pluginData) {
        dirPath = item.pluginData.dirPath;
      }

      if (dirPath) {
        const uri = vscode.Uri.file(dirPath);
        await vscode.commands.executeCommand('revealFileInOS', uri);
      }
    }
  );

  // --- Open MCP Schema ---
  const openMcpSchemaCmd = vscode.commands.registerCommand(
    'agentSkillManager.openMcpSchema',
    async (item?: McpTreeItem) => {
      if (item?.toolData?.schemaPath) {
        const doc = await vscode.workspace.openTextDocument(item.toolData.schemaPath);
        await vscode.window.showTextDocument(doc);
      }
    }
  );

  // --- Copy MCP Schema ---
  const copyMcpSchemaCmd = vscode.commands.registerCommand(
    'agentSkillManager.copyMcpSchema',
    async (item?: McpTreeItem) => {
      if (item?.toolData?.schemaPath) {
        const content = await FileService.readText(item.toolData.schemaPath);
        if (content) {
          await vscode.env.clipboard.writeText(content);
          vscode.window.showInformationMessage(`Schema "${item.toolData.name}" copiado para o clipboard`);
        }
      }
    }
  );

  // --- Open Plugin Repo ---
  const openPluginRepoCmd = vscode.commands.registerCommand(
    'agentSkillManager.openPluginRepo',
    async (item?: PluginTreeItem) => {
      if (item?.pluginData?.config.repository) {
        await vscode.env.openExternal(vscode.Uri.parse(item.pluginData.config.repository));
      } else {
        vscode.window.showWarningMessage('Este plugin não tem repositório configurado');
      }
    }
  );

  // --- Open Dashboard (placeholder para Fase 3) ---
  const openDashboardCmd = vscode.commands.registerCommand(
    'agentSkillManager.openDashboard',
    () => {
      vscode.window.showInformationMessage('Dashboard será implementado na Fase 3');
    }
  );

  // --- Search Skills ---
  const searchSkillsCmd = vscode.commands.registerCommand(
    'agentSkillManager.searchSkills',
    async () => {
      // Quick pick com todas as skills
      const skillsDirs = await FileService.listDirectories(ConfigService.skillsPath);
      const builtinDirs = await FileService.listDirectories(ConfigService.builtinSkillsPath);

      const allSkills = [
        ...skillsDirs.map(s => ({ label: `$(sparkle) ${s}`, description: 'User Skill', detail: path.join(ConfigService.skillsPath, s) })),
        ...builtinDirs.map(s => ({ label: `$(tools) ${s}`, description: 'Builtin Skill', detail: path.join(ConfigService.builtinSkillsPath, s) }))
      ];

      const selected = await vscode.window.showQuickPick(allSkills, {
        placeHolder: 'Buscar skill por nome...',
        matchOnDescription: true,
        matchOnDetail: true
      });

      if (selected?.detail) {
        const skillFile = path.join(selected.detail, 'SKILL.md');
        if (await FileService.existsAsync(skillFile)) {
          const doc = await vscode.workspace.openTextDocument(skillFile);
          await vscode.window.showTextDocument(doc);
        }
      }
    }
  );

  // --- Open Settings ---
  const openSettingsCmd = vscode.commands.registerCommand(
    'agentSkillManager.openSettings',
    () => ConfigService.openSettings()
  );

  // ============================================================
  // 4. File Watchers (auto-refresh)
  // ============================================================

  if (ConfigService.autoRefresh) {
    const skillWatcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(ConfigService.skillsPath), '**/*')
    );
    skillWatcher.onDidChange(() => skillProvider.refresh());
    skillWatcher.onDidCreate(() => skillProvider.refresh());
    skillWatcher.onDidDelete(() => skillProvider.refresh());

    const mcpWatcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(ConfigService.mcpPath), '**/*')
    );
    mcpWatcher.onDidChange(() => mcpProvider.refresh());
    mcpWatcher.onDidCreate(() => mcpProvider.refresh());
    mcpWatcher.onDidDelete(() => mcpProvider.refresh());

    const pluginWatcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(ConfigService.pluginsPath), '**/*')
    );
    pluginWatcher.onDidChange(() => pluginProvider.refresh());
    pluginWatcher.onDidCreate(() => pluginProvider.refresh());
    pluginWatcher.onDidDelete(() => pluginProvider.refresh());

    context.subscriptions.push(skillWatcher, mcpWatcher, pluginWatcher);
  }

  // ============================================================
  // 5. Configuration Watcher
  // ============================================================

  const configWatcher = ConfigService.watchConfiguration(() => {
    skillProvider.refresh();
    mcpProvider.refresh();
    pluginProvider.refresh();
    setTimeout(() => updateStatusBar(statusBarItem, skillProvider, mcpProvider, pluginProvider), 500);
  });

  // ============================================================
  // 6. Registra tudo nos subscriptions
  // ============================================================

  context.subscriptions.push(
    skillTreeView,
    mcpTreeView,
    pluginTreeView,
    statusBarItem,
    refreshAllCmd,
    refreshSkillsCmd,
    refreshMcpsCmd,
    refreshPluginsCmd,
    openSkillFileCmd,
    toggleSkillCmd,
    createSkillCmd,
    deleteSkillCmd,
    revealCmd,
    openMcpSchemaCmd,
    copyMcpSchemaCmd,
    openPluginRepoCmd,
    openDashboardCmd,
    searchSkillsCmd,
    openSettingsCmd,
    configWatcher
  );

  console.log('Agent Skill Manager activated');
}

/**
 * Atualiza o texto da status bar com contagens.
 */
function updateStatusBar(
  item: vscode.StatusBarItem,
  skillProvider: SkillTreeProvider,
  mcpProvider: McpTreeProvider,
  pluginProvider: PluginTreeProvider
): void {
  const skills = skillProvider.totalSkills;
  const mcps = mcpProvider.totalServers;
  const plugins = pluginProvider.totalPlugins;
  item.text = `$(sparkle) ${skills} Skills | $(plug) ${mcps} MCPs | $(extensions) ${plugins} Plugins`;
}

export function deactivate() {
  // Cleanup quando a extensão é desativada
}
