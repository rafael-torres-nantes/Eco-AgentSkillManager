import { SkillMetadata } from '../models/types.js';

/**
 * Parseia o frontmatter YAML de um arquivo SKILL.md.
 *
 * O frontmatter segue o formato:
 * ```
 * ---
 * name: skill-name
 * description: "Descrição da skill"
 * allowed-tools: Bash(tool:*)
 * ---
 * ```
 *
 * Usa parsing manual para evitar dependência pesada do pacote `yaml`
 * em casos simples. Fallback para o pacote `yaml` se disponível.
 */
export class SkillParser {

  /**
   * Extrai o frontmatter YAML do conteúdo de um SKILL.md.
   *
   * Args:
   *   content: Conteúdo completo do arquivo SKILL.md.
   *
   * Returns:
   *   Objeto com os metadados parseados, ou null se não houver frontmatter.
   */
  static parseFrontmatter(content: string): SkillMetadata | null {
    const trimmed = content.trim();

    if (!trimmed.startsWith('---')) {
      return null;
    }

    const endIndex = trimmed.indexOf('---', 3);
    if (endIndex === -1) {
      return null;
    }

    const frontmatterBlock = trimmed.substring(3, endIndex).trim();
    return this.parseYamlSimple(frontmatterBlock);
  }

  /**
   * Parser YAML simplificado para frontmatter de SKILL.md.
   * Suporta pares key: value em uma linha, com valores entre aspas ou não.
   *
   * Args:
   *   yamlBlock: Bloco YAML puro (sem os delimitadores ---).
   *
   * Returns:
   *   SkillMetadata parseado.
   */
  private static parseYamlSimple(yamlBlock: string): SkillMetadata {
    const result: Record<string, string> = {};

    const lines = yamlBlock.split('\n');
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (trimmedLine.length === 0 || trimmedLine.startsWith('#')) {
        continue;
      }

      const colonIndex = trimmedLine.indexOf(':');
      if (colonIndex === -1) {
        continue;
      }

      const key = trimmedLine.substring(0, colonIndex).trim();
      let value = trimmedLine.substring(colonIndex + 1).trim();

      // Remove aspas envolventes
      if ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))) {
        value = value.substring(1, value.length - 1);
      }

      result[key] = value;
    }

    return {
      name: result['name'] || 'unknown',
      description: result['description'] || '',
      allowedTools: result['allowed-tools'] || undefined
    };
  }

  /**
   * Extrai o conteúdo Markdown (sem o frontmatter) de um SKILL.md.
   *
   * Args:
   *   content: Conteúdo completo do arquivo SKILL.md.
   *
   * Returns:
   *   Conteúdo Markdown sem o bloco de frontmatter.
   */
  static extractMarkdownBody(content: string): string {
    const trimmed = content.trim();

    if (!trimmed.startsWith('---')) {
      return trimmed;
    }

    const endIndex = trimmed.indexOf('---', 3);
    if (endIndex === -1) {
      return trimmed;
    }

    return trimmed.substring(endIndex + 3).trim();
  }

  /**
   * Gera o conteúdo de um SKILL.md template para uma nova skill.
   *
   * Args:
   *   name: Nome da skill.
   *   description: Descrição da skill.
   *
   * Returns:
   *   Conteúdo completo do SKILL.md com frontmatter e template Markdown.
   */
  static generateSkillTemplate(name: string, description: string): string {
    return `---
name: ${name}
description: "${description}"
---

# ${name}

## Visão Geral

${description}

## Quando Usar

<!-- Descreva os triggers que ativam esta skill -->

## Instruções

<!-- Instruções detalhadas para o agente -->
`;
  }
}
