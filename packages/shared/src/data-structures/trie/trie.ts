import type { ITrie, ITrieNode, TrieOptions, TrieSearchResult } from './trie.interface';

class TrieNode implements ITrieNode {
  char: string;
  isEndOfWord = false;
  children: Map<string, ITrieNode> = new Map();
  wordCount = 0;

  constructor(char = '') {
    this.char = char;
  }
}

/**
 * Trie (Prefix Tree) — code-point safe (emoji/surrogate pairs) with accurate wordCount.
 */
export class Trie implements ITrie {
  private root: ITrieNode = new TrieNode();
  private options: Required<TrieOptions>;
  private wordCount = 0;

  constructor(options: TrieOptions = {}) {
    this.options = {
      caseSensitive: options.caseSensitive ?? false,
      maxSuggestions: options.maxSuggestions ?? 10,
      allowPartial: options.allowPartial ?? true,
    };
  }

  insert(word: string): void {
    if (!word) return;
    const normalized = this.normalize(word);
    let node = this.root;
    const path: ITrieNode[] = [];

    for (const char of normalized) {
      let child = node.children.get(char);
      if (!child) {
        child = new TrieNode(char);
        node.children.set(char, child);
      }
      node = child;
      path.push(node);
    }

    // Only increment ancestor counts when adding a genuinely new word.
    if (!node.isEndOfWord) {
      node.isEndOfWord = true;
      this.wordCount++;
      for (let i = 0; i < path.length; i++) {
        path[i].wordCount++;
      }
    }
  }

  search(word: string): boolean {
    if (!word) return false;
    const node = this.findNode(this.normalize(word));
    return node !== null && node.isEndOfWord;
  }

  startsWith(prefix: string): boolean {
    if (!prefix) return true;
    return this.findNode(this.normalize(prefix)) !== null;
  }

  autocomplete(prefix: string, maxResults?: number): string[] {
    const max = maxResults ?? this.options.maxSuggestions;
    const normalized = this.normalize(prefix);
    const node = this.findNode(normalized);
    if (!node) return [];

    const suggestions: string[] = [];
    this.collectWords(node, normalized, suggestions, max);

    if (!this.options.caseSensitive && prefix) {
      return suggestions.map((word) => this.restoreCase(word, prefix));
    }
    return suggestions;
  }

  find(term: string): TrieSearchResult {
    const normalized = this.normalize(term);
    const node = this.findNode(normalized);
    if (!node) {
      return { term, isComplete: false, suggestions: [], count: 0 };
    }
    return {
      term,
      isComplete: node.isEndOfWord,
      suggestions: this.autocomplete(term),
      count: node.wordCount,
    };
  }

  delete(word: string): boolean {
    if (!word) return false;
    const codePoints = Array.from(this.normalize(word));
    return this.deleteRecursive(this.root, codePoints, 0);
  }

  clear(): void {
    this.root = new TrieNode();
    this.wordCount = 0;
  }

  getAllWords(): string[] {
    const words: string[] = [];
    this.collectWords(this.root, '', words, Infinity);
    return words;
  }

  size(): number {
    return this.wordCount;
  }

  isEmpty(): boolean {
    return this.wordCount === 0;
  }

  private normalize(str: string): string {
    return this.options.caseSensitive ? str : str.toLowerCase();
  }

  private restoreCase(suggestion: string, prefix: string): string {
    const sugChars = Array.from(suggestion);
    const preChars = Array.from(prefix);
    if (sugChars.length < preChars.length) return suggestion;

    let result = '';
    for (let i = 0; i < preChars.length; i++) {
      const p = preChars[i];
      result += p === p.toUpperCase() && p !== p.toLowerCase()
        ? sugChars[i].toUpperCase()
        : sugChars[i].toLowerCase();
    }
    for (let i = preChars.length; i < sugChars.length; i++) {
      result += sugChars[i];
    }
    return result;
  }

  private findNode(word: string): ITrieNode | null {
    let node = this.root;
    for (const char of word) {
      const child = node.children.get(char);
      if (!child) return null;
      node = child;
    }
    return node;
  }

  private collectWords(
    node: ITrieNode,
    prefix: string,
    results: string[],
    maxResults: number
  ): void {
    if (results.length >= maxResults) return;
    if (node.isEndOfWord) {
      results.push(prefix);
      if (results.length >= maxResults) return;
    }

    const sortedChildren = Array.from(node.children.keys()).sort();
    for (const char of sortedChildren) {
      if (results.length >= maxResults) break;
      this.collectWords(node.children.get(char)!, prefix + char, results, maxResults);
    }
  }

  private deleteRecursive(node: ITrieNode, chars: string[], index: number): boolean {
    if (index === chars.length) {
      if (!node.isEndOfWord) return false;
      node.isEndOfWord = false;
      this.wordCount--;
      return true;
    }

    const char = chars[index];
    const childNode = node.children.get(char);
    if (!childNode) return false;

    const deleted = this.deleteRecursive(childNode, chars, index + 1);
    if (deleted) {
      childNode.wordCount--;
      if (childNode.children.size === 0 && !childNode.isEndOfWord) {
        node.children.delete(char);
      }
    }
    return deleted;
  }
}
