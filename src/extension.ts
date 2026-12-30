import * as vscode from 'vscode';
import * as path from 'path';
import { SkillTreeProvider, SkillTreeItem } from './providers/SkillTreeProvider.js';
import { McpTreeProvider, McpTreeItem } from './providers/McpTreeProvider.js';
import { PluginTreeProvider, PluginTreeItem } from './providers/PluginTreeProvider.js';
import { AgentTreeProvider } from './providers/AgentTreeProvider.js';
import { RoutineTreeProvider, RoutineTreeItem } from './providers/RoutineTreeProvider.js';
import { ConfigService } from './services/ConfigService.js';
import { FileService } from './services/FileService.js';
import { SkillParser } from './services/SkillParser.js';
import { IconService } from './services/IconService.js';
import { HubPanel } from './hub/HubPanel.js';
import { SkillData } from './models/types.js';

/**
 * Ponto de entrada da extensão Agent Skill Manager.
 * Registra providers, comandos, watchers e status bar.
 */
export function activate(context: vscode.ExtensionContext) {

  ConfigService.setExtensionPath(context.extensionPath);
  IconService.init(context.extensionPath);

  // ============================================================
  // 1. Inicializa os TreeDataProviders
  // ============================================================

  const skillProvider = new SkillTreeProvider();
  const mcpProvider = new McpTreeProvider();
  const pluginProvider = new PluginTreeProvider();
  const agentProvider = new AgentTreeProvider();
  const routineProvider = new RoutineTreeProvider();

  // Registra tree views com opções avançadas
  const skillTreeView = vscode.window.createTreeView('skillsTreeView', {
    treeDataProvider: skillProvider,
    showCollapseAll: true,
    manageCheckboxStateManually: true
  });

  skillTreeView.onDidChangeCheckboxState(async (e) => {
    for (const [item, state] of e.items) {
      if (item instanceof SkillTreeItem && item.skillData) {
        const data = item.skillData;
        if (data.source !== 'user') {
          vscode.window.showInformationMessage('Apenas skills de usuário podem ser ativadas/desativadas.');
          skillProvider.refresh();
          continue;
        }

        const skillDir = data.dirPath;
        const enabledPath = path.join(skillDir, 'SKILL.md');
        const disabledPath = path.join(skillDir, 'SKILL.md.disabled');

        try {
          if (state === vscode.TreeItemCheckboxState.Checked && !data.enabled) {
            await FileService.rename(disabledPath, enabledPath);
            applyOptimisticToggle(item, true, skillProvider);
          } else if (state === vscode.TreeItemCheckboxState.Unchecked && data.enabled) {
            await FileService.rename(enabledPath, disabledPath);
            applyOptimisticToggle(item, false, skillProvider);
          } else {
            continue;
          }
          // A caixa já mostra o resultado; o aviso só entra quando ele vale também do outro lado.
          if (await serveAosDois(data)) {
            vscode.window.showInformationMessage(textoDoToggle(data, true));
          }
        } catch (err) {
          vscode.window.showErrorMessage(`Erro ao alternar skill: ${err}`);
        }
      }
    }
    skillProvider.refresh();
  });

  const mcpTreeView = vscode.window.createTreeView('mcpTreeView', {
    treeDataProvider: mcpProvider,
    showCollapseAll: true
  });

  const agentTreeView = vscode.window.createTreeView('agentTreeView', {
    treeDataProvider: agentProvider,
    showCollapseAll: true
  });

  const pluginTreeView = vscode.window.createTreeView('pluginsTreeView', {
    treeDataProvider: pluginProvider,
    showCollapseAll: true
  });

  const routineTreeView = vscode.window.createTreeView('routinesTreeView', {
    treeDataProvider: routineProvider,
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
  const atualizarBarra = () => updateStatusBar(statusBarItem, skillProvider, mcpProvider, pluginProvider, agentProvider, routineProvider);
  void atualizarBarra();
  statusBarItem.show();

  // Todo refresh avisa aqui, inclusive o dos observadores de arquivo, que chegam em rajada.
  let esperaDaBarra: NodeJS.Timeout | undefined;
  const agendarBarra = () => {
    clearTimeout(esperaDaBarra);
    esperaDaBarra = setTimeout(atualizarBarra, 500);
  };
  context.subscriptions.push(
    skillProvider.onDidChangeTreeData(agendarBarra),
    mcpProvider.onDidChangeTreeData(agendarBarra),
    pluginProvider.onDidChangeTreeData(agendarBarra),
    agentProvider.onDidChangeTreeData(agendarBarra),
    routineProvider.onDidChangeTreeData(agendarBarra)
  );

  // ============================================================
  // 3. Registra Comandos
  // ============================================================

  // --- Refresh ---
  const refreshAllCmd = vscode.commands.registerCommand('agentSkillManager.refreshAll', () => {
    skillProvider.refresh();
    mcpProvider.refresh();
    pluginProvider.refresh();
    agentProvider.refresh();
    routineProvider.refresh();
    vscode.window.showInformationMessage('Agent Skill Manager: All views refreshed');
  });

  const refreshSkillsCmd = vscode.commands.registerCommand('agentSkillManager.refreshSkills', () => {
    skillProvider.refresh();
  });

  const refreshMcpsCmd = vscode.commands.registerCommand('agentSkillManager.refreshMcps', () => {
    mcpProvider.refresh();
  });

  const refreshPluginsCmd = vscode.commands.registerCommand('agentSkillManager.refreshPlugins', () => {
    pluginProvider.refresh();
  });

  const refreshAgentsCmd = vscode.commands.registerCommand('agentSkillManager.refreshAgents', () => {
    agentProvider.refresh();
  });

  const refreshRoutinesCmd = vscode.commands.registerCommand('agentSkillManager.refreshRoutines', () => {
    routineProvider.refresh();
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
          applyOptimisticToggle(item, false, skillProvider);
        } else {
          // Ativar: renomeia SKILL.md.disabled → SKILL.md
          await FileService.rename(disabledPath, enabledPath);
          applyOptimisticToggle(item, true, skillProvider);
        }
        vscode.window.showInformationMessage(textoDoToggle(data, await serveAosDois(data)));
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
      const ecosystemSelection = await vscode.window.showQuickPick(
        [{ label: '🤖 Claude', value: 'claude' }, { label: '🌌 Gemini', value: 'gemini' }],
        { placeHolder: 'Escolha o ecossistema para a nova skill' }
      );
      if (!ecosystemSelection) { return; }
      const ecosystem = ecosystemSelection.value as 'claude' | 'gemini';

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

      const basePath = ConfigService.getSkillsPath(ecosystem);
      const skillDir = path.join(basePath, name);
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
        vscode.window.showInformationMessage(`Skill "${name}" criada com sucesso no ecossistema ${ecosystemSelection.label}`);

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
      const original = await FileService.realPath(data.dirPath);
      const ehAtalho = await FileService.isLink(data.dirPath);

      // Excluir um atalho só atinge o outro lado quando as duas raízes são a mesma pasta.
      const mesmaRaiz = await FileService.realPath(path.dirname(data.dirPath)) === await FileService.realPath(outraRaiz(data));
      const saiDosDois = await serveAosDois(data) && (!ehAtalho || mesmaRaiz);

      const oQueVai = ehAtalho ? 'Só o atalho vai' : 'A pasta inteira vai';
      const avisoOriginal = ehAtalho ? `\n\nA pasta original continua em: ${original}` : '';
      const avisoDosDois = saiDosDois ? '\n\nA mesma pasta serve aos dois ecossistemas: a skill sai do Claude e do Gemini.' : '';
      const botao = saiDosDois ? 'Excluir dos dois' : 'Sim, deletar';
      const confirm = await vscode.window.showWarningMessage(
        `Tem certeza que deseja deletar a skill "${data.metadata.name}"?\n\n${oQueVai} para a Lixeira: ${data.dirPath}${avisoOriginal}${avisoDosDois}`,
        { modal: true },
        botao
      );

      if (confirm !== botao) {return;}

      try {
        await FileService.delete(data.dirPath);
        skillProvider.refresh();
        vscode.window.showInformationMessage(`Skill "${data.metadata.name}" enviada para a Lixeira`);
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

  // --- Open Dashboard (Painel de Agentes) ---
  const openDashboardCmd = vscode.commands.registerCommand(
    'agentSkillManager.openDashboard',
    () => {
      HubPanel.abrir(context);
    }
  );

  // --- Search Skills ---
  const searchSkillsCmd = vscode.commands.registerCommand(
    'agentSkillManager.searchSkills',
    async () => {
      const allSkills: {label: string, description: string, detail: string}[] = [];

      try {
        const claudeDirs = await FileService.listDirectories(ConfigService.claudeSkillsPath);
        allSkills.push(...claudeDirs.map(s => ({ label: `$(hub) ${s}`, description: 'Claude Skill', detail: path.join(ConfigService.claudeSkillsPath, s) })));
      } catch (e) {}

      try {
        const geminiDirs = await FileService.listDirectories(ConfigService.geminiSkillsPath);
        allSkills.push(...geminiDirs.map(s => ({ label: `$(sparkle) ${s}`, description: 'Gemini Skill', detail: path.join(ConfigService.geminiSkillsPath, s) })));
      } catch (e) {}

      try {
        const builtinDirs = await FileService.listDirectories(ConfigService.geminiBuiltinSkillsPath);
        allSkills.push(...builtinDirs.map(s => ({ label: `$(tools) ${s}`, description: 'Builtin Skill', detail: path.join(ConfigService.geminiBuiltinSkillsPath, s) })));
      } catch (e) {}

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

  // --- Run Agy ---
  const runAgyCmd = vscode.commands.registerCommand(
    'agentSkillManager.runAgy',
    () => {
      const terminal = vscode.window.createTerminal('Antigravity');
      terminal.show();
      terminal.sendText('agy --dangerously-skip-permissions');
    }
  );

  // --- Run Claude ---
  const runClaudeCmd = vscode.commands.registerCommand(
    'agentSkillManager.runClaude',
    () => {
      const terminal = vscode.window.createTerminal('Claude');
      terminal.show();
      terminal.sendText('claude');
    }
  );

  // --- Open Settings ---
  const openSettingsCmd = vscode.commands.registerCommand(
    'agentSkillManager.openSettings',
    () => ConfigService.openSettings()
  );

  // --- Run Script (AI Ecosystem Control) ---
  const runScriptCmd = vscode.commands.registerCommand(
    'agentSkillManager.runScript',
    (item?: RoutineTreeItem) => {
      if (!item?.scriptData?.fullPath) {return;}

      const terminal = vscode.window.createTerminal(`Script: ${item.scriptData.name}`);
      terminal.show();
      terminal.sendText(`& "${item.scriptData.fullPath}"`);
    }
  );



  // --- Watchers para Auto-Refresh ---
  const watchers: vscode.FileSystemWatcher[] = [];

  const updateWatchers = () => {
    watchers.forEach(w => w.dispose());
    watchers.length = 0;

    if (ConfigService.autoRefresh) {
      // Claude
      if (ConfigService.claudeSkillsPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(ConfigService.claudeSkillsPath), '**/*')));
      }
      if (ConfigService.claudeMcpConfigPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(ConfigService.claudeMcpConfigPath)), path.basename(ConfigService.claudeMcpConfigPath))));
      }
      if (ConfigService.claudePluginsConfigPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(ConfigService.claudePluginsConfigPath)), path.basename(ConfigService.claudePluginsConfigPath))));
      }
      if (ConfigService.claudeAgentsPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(ConfigService.claudeAgentsPath), '**/*')));
      }

      // Gemini
      if (ConfigService.geminiSkillsPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(ConfigService.geminiSkillsPath), '**/*')));
      }
      if (ConfigService.geminiMcpPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(ConfigService.geminiMcpPath), '**/*')));
      }
      if (ConfigService.geminiPluginsPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(ConfigService.geminiPluginsPath), '**/*')));
      }
      if (ConfigService.geminiAgentsPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(ConfigService.geminiAgentsPath), '**/*')));
      }

      // Rotinas — scripts do AI Ecosystem Control
      if (ConfigService.aiEcosystemScriptsPath) {
        watchers.push(vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(ConfigService.aiEcosystemScriptsPath), '**/*.ps1')));
      }

      watchers.forEach(w => {
        w.onDidChange(() => { skillProvider.refresh(); mcpProvider.refresh(); pluginProvider.refresh(); agentProvider.refresh(); routineProvider.refresh(); });
        w.onDidCreate(() => { skillProvider.refresh(); mcpProvider.refresh(); pluginProvider.refresh(); agentProvider.refresh(); routineProvider.refresh(); });
        w.onDidDelete(() => { skillProvider.refresh(); mcpProvider.refresh(); pluginProvider.refresh(); agentProvider.refresh(); routineProvider.refresh(); });
      });
    }
  };

  const configWatcher = ConfigService.watchConfiguration(() => {
    skillProvider.refresh();
    mcpProvider.refresh();
    pluginProvider.refresh();
    agentProvider.refresh();
    routineProvider.refresh();
    updateWatchers();
  });
  
  updateWatchers();

  // ============================================================
  // 6. Registra tudo nos subscriptions
  // ============================================================

  context.subscriptions.push(
    skillTreeView,
    mcpTreeView,
    agentTreeView,
    pluginTreeView,
    routineTreeView,
    statusBarItem,
    refreshAllCmd,
    refreshSkillsCmd,
    refreshMcpsCmd,
    refreshAgentsCmd,
    refreshPluginsCmd,
    refreshRoutinesCmd,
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
    runAgyCmd,
    runClaudeCmd,
    runScriptCmd,
    openSettingsCmd,
    configWatcher
  );

  console.log('Agent Skill Manager activated');
}

/**
 * Atualiza o texto da status bar com contagens.
 */
async function updateStatusBar(
  item: vscode.StatusBarItem,
  skillProvider: SkillTreeProvider,
  mcpProvider: McpTreeProvider,
  pluginProvider: PluginTreeProvider,
  agentProvider: AgentTreeProvider,
  routineProvider: RoutineTreeProvider
): Promise<void> {
  // Cada view só carrega quando aparece: sem isto, a barra mostraria 0 até abrir todas.
  await Promise.allSettled([
    skillProvider.loadAllSkills(),
    mcpProvider.loadServers(),
    pluginProvider.loadPlugins(),
    agentProvider.loadAgents(),
    routineProvider.loadScripts()
  ]);
  const skills = skillProvider.totalSkills;
  const mcps = mcpProvider.totalServers;
  const plugins = pluginProvider.totalPlugins;
  const agents = agentProvider.totalAgents;
  const routines = routineProvider.totalScripts;
  item.text = `$(sparkle) ${skills} Skills | $(plug) ${mcps} MCPs | $(robot) ${agents} Agents | $(extensions) ${plugins} Plugins | $(sync) ${routines} Rotinas`;
}

function outraRaiz(data: SkillData): string {
  return ConfigService.getSkillsPath(data.ecosystem === 'claude' ? 'gemini' : 'claude');
}

/** Diz se o outro ecossistema usa esta mesma pasta, por atalho na raiz ou na própria skill. */
async function serveAosDois(data: SkillData): Promise<boolean> {
  const real = await FileService.realPath(data.dirPath);
  return real !== null && real === await FileService.realPath(path.join(outraRaiz(data), data.id));
}

function textoDoToggle(data: SkillData, nosDois: boolean): string {
  return `Skill "${data.metadata.name}" ${data.enabled ? 'ativada' : 'desativada'}${nosDois ? ' no Claude e no Gemini' : ''}`;
}

/**
 * Aplica feedback visual imediato ao togglar uma skill (ícone/tooltip do item
 * já refletem o novo estado antes do refresh completo do provider reconciliar
 * com o filesystem).
 */
function applyOptimisticToggle(item: SkillTreeItem, enabled: boolean, provider: SkillTreeProvider): void {
  if (!item.skillData) {return;}
  item.skillData.enabled = enabled;
  item.refreshVisual();
  provider.notifyItemChanged(item);
}

export function deactivate() {
  // Cleanup quando a extensão é desativada
}
