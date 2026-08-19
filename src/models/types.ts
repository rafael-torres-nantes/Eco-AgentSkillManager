/**
 * Tipos e interfaces compartilhados do Agent Skill Manager.
 */

export type Ecosystem = 'claude' | 'gemini';

/** Dados parseados do frontmatter YAML de um SKILL.md */
export interface SkillMetadata {
  name: string;
  description: string;
  allowedTools?: string;
}

/** Representação de uma skill no filesystem */
export interface SkillData {
  /** Nome da skill (nome do diretório) */
  id: string;
  /** Ecossistema ao qual a skill pertence */
  ecosystem: Ecosystem;
  /** Metadados parseados do SKILL.md */
  metadata: SkillMetadata;
  /** Caminho absoluto da pasta da skill */
  dirPath: string;
  /** Caminho absoluto do SKILL.md */
  skillFilePath: string;
  /** Se a skill está ativa (SKILL.md existe e não está .disabled) */
  enabled: boolean;
  /** Origem da skill: user, builtin, ou plugin */
  source: SkillSource;
  /** Subpastas encontradas (rules/, references/, scripts/, etc.) */
  subfolders: string[];
  /** Arquivos encontrados na raiz da skill */
  rootFiles: string[];
}

export type SkillSource = 'user' | 'builtin' | 'plugin';

/** Representação de um servidor MCP */
export interface McpServerData {
  /** Nome do servidor (nome do diretório ou nome na config do Claude) */
  id: string;
  /** Ecossistema ao qual o MCP pertence */
  ecosystem: Ecosystem;
  /** Caminho absoluto da pasta do servidor ou command path */
  dirPath: string;
  /** Lista de tools disponíveis */
  tools: McpToolData[];
  /** Se tem instructions.md */
  hasInstructions: boolean;
}

/** Representação de uma tool de MCP */
export interface McpToolData {
  /** Nome da tool (nome do arquivo sem .json) */
  name: string;
  /** Caminho absoluto do schema JSON */
  schemaPath: string;
  /** Descrição parseada do schema (se disponível) */
  description?: string;
}

/** Representação de um plugin */
export interface PluginData {
  /** Nome do plugin (nome do diretório) */
  id: string;
  /** Ecossistema ao qual o plugin pertence */
  ecosystem: Ecosystem;
  /** Caminho absoluto da pasta do plugin */
  dirPath: string;
  /** Metadados do plugin.json */
  config: PluginConfig;
  /** Skills embutidas no plugin */
  skills: SkillData[];
}

/** Estrutura do plugin.json */
export interface PluginConfig {
  name: string;
  version: string;
  description: string;
  author?: {
    name: string;
    email?: string;
  };
  repository?: string;
  license?: string;
  keywords?: string[];
}
