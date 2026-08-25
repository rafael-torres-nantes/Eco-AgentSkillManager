import { exec } from 'child_process';
import { promisify } from 'util';
import { McpConnectionStatus } from '../models/types.js';

const execAsync = promisify(exec);

/** Um servidor MCP reportado pelo comando `claude mcp list` */
export interface McpCliServerInfo {
  name: string;
  target: string;
  status: McpConnectionStatus;
  statusText: string;
}

/**
 * Executa `claude mcp list` e parseia os servidores MCP configurados.
 * Cobre tanto servidores locais (stdio) quanto conectores remotos claude.ai
 * (Notion, Gmail, etc.), que não ficam gravados em ~/.claude.json.
 */
export class McpCliService {
  private static readonly LINE_PATTERN = /^(.+?):\s(.+)\s-\s(.+)$/;

  /**
   * Lista os servidores MCP configurados no escopo do diretório informado.
   * Retorna lista vazia (sem lançar) se o CLI `claude` não estiver disponível.
   */
  static async listServers(cwd?: string): Promise<McpCliServerInfo[]> {
    try {
      const { stdout } = await execAsync('claude mcp list', { cwd, timeout: 15000 });
      return this.parse(stdout);
    } catch (e) {
      console.error('Falha ao executar "claude mcp list":', e);
      return [];
    }
  }

  private static parse(stdout: string): McpCliServerInfo[] {
    const servers: McpCliServerInfo[] = [];

    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      const match = line.match(this.LINE_PATTERN);
      if (!match) {continue;}

      const [, name, target, statusText] = match;
      servers.push({
        name: name.trim(),
        target: target.trim(),
        status: this.resolveStatus(statusText),
        statusText: statusText.trim()
      });
    }

    return servers;
  }

  private static resolveStatus(statusText: string): McpConnectionStatus {
    if (statusText.includes('✔')) {return 'connected';}
    if (statusText.includes('✗')) {return 'failed';}
    if (statusText.includes('⏸')) {return 'pending';}
    if (statusText.toLowerCase().includes('auth')) {return 'needsAuth';}
    return 'unknown';
  }
}
