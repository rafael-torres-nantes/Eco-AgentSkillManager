import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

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
   * Caminho real, sem atalhos no meio. `null` se não existe ou se o atalho está quebrado.
   */
  static async realPath(targetPath: string): Promise<string | null> {
    return fs.promises.realpath(targetPath).catch(() => null);
  }

  /**
   * Diz se o próprio caminho é um atalho (link simbólico ou junção).
   */
  static async isLink(targetPath: string): Promise<boolean> {
    return fs.promises.lstat(targetPath).then(s => s.isSymbolicLink(), () => false);
  }

  /**
   * Lista diretórios filhos de um path (em ordem alfabética), incluindo atalhos para diretório.
   * Quem desce em subpastas passa `followLinks: false`: um atalho para a pasta de cima não teria fim.
   */
  static async listDirectories(dirPath: string, followLinks = true): Promise<string[]> {
    if (!await this.existsAsync(dirPath)) {
      return [];
    }

    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    const isDir = await Promise.all(entries.map(entry =>
      entry.isDirectory() || (followLinks && entry.isSymbolicLink() &&
        fs.promises.stat(path.join(dirPath, entry.name)).then(s => s.isDirectory(), () => false))
    ));
    return entries
      .filter((_, i) => isDir[i])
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
   * Move um arquivo ou diretório para a Lixeira. Se a Lixeira recusar, lança erro e nada é apagado.
   */
  static async delete(targetPath: string): Promise<void> {
    await vscode.workspace.fs.delete(vscode.Uri.file(targetPath), { recursive: true, useTrash: true });
  }

  /**
   * Cria um diretório recursivamente.
   */
  static async createDirectory(dirPath: string): Promise<void> {
    await fs.promises.mkdir(dirPath, { recursive: true });
  }
}
