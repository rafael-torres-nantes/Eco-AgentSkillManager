import * as fs from 'fs';
import * as path from 'path';

/**
 * Utilitários para operações de filesystem síncronas e assíncronas.
 * Usado pelos providers para ler diretórios, arquivos JSON e Markdown.
 */
export class FileService {

  /**
   * Verifica se um caminho existe.
   */
  static exists(filePath: string): boolean {
    try {
      fs.accessSync(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Verifica se um caminho existe (async).
   */
  static async existsAsync(filePath: string): Promise<boolean> {
    try {
      await fs.promises.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Lista diretórios filhos de um path (em ordem alfabética).
   */
  static async listDirectories(dirPath: string): Promise<string[]> {
    if (!await this.existsAsync(dirPath)) {
      return [];
    }

    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    return entries
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort((a, b) => a.localeCompare(b));
  }

  /**
   * Lista arquivos em um diretório, opcionalmente filtrados por extensão (em ordem alfabética).
   */
  static async listFiles(dirPath: string, extension?: string): Promise<string[]> {
    if (!await this.existsAsync(dirPath)) {
      return [];
    }

    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    return entries
      .filter(entry => {
        if (!entry.isFile()) {return false;}
        if (extension) {return entry.name.endsWith(extension);}
        return true;
      })
      .map(entry => entry.name)
      .sort((a, b) => a.localeCompare(b));
  }

  /**
   * Lê e parseia um arquivo JSON.
   */
  static async readJson<T>(filePath: string): Promise<T | null> {
    try {
      const content = await fs.promises.readFile(filePath, 'utf-8');
      return JSON.parse(content) as T;
    } catch {
      return null;
    }
  }

  /**
   * Lê um arquivo de texto (Markdown, etc).
   */
  static async readText(filePath: string): Promise<string | null> {
    try {
      return await fs.promises.readFile(filePath, 'utf-8');
    } catch {
      return null;
    }
  }

  /**
   * Escreve texto em um arquivo, criando diretórios pai se necessário.
   */
  static async writeText(filePath: string, content: string): Promise<void> {
    const dir = path.dirname(filePath);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(filePath, content, 'utf-8');
  }

  /**
   * Renomeia ou move um arquivo/diretório.
   */
  static async rename(oldPath: string, newPath: string): Promise<void> {
    await fs.promises.rename(oldPath, newPath);
  }

  /**
   * Deleta um arquivo ou diretório recursivamente.
   */
  static async delete(targetPath: string): Promise<void> {
    const stat = await fs.promises.stat(targetPath);
    if (stat.isDirectory()) {
      await fs.promises.rm(targetPath, { recursive: true, force: true });
    } else {
      await fs.promises.unlink(targetPath);
    }
  }

  /**
   * Cria um diretório recursivamente.
   */
  static async createDirectory(dirPath: string): Promise<void> {
    await fs.promises.mkdir(dirPath, { recursive: true });
  }
}
