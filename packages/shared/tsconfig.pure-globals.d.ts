/**
 * Minimal universal runtime globals present in Browser, Node.js, Deno, Bun, and Web Workers.
 * Intentionally excludes all DOM globals (`window`, `document`, `HTMLElement`, `Event`, etc.).
 */
interface ConsoleLike {
  log(...data: unknown[]): void;
  warn(...data: unknown[]): void;
  error(...data: unknown[]): void;
}

interface AbortSignalLike {
  readonly aborted: boolean;
  readonly reason: unknown;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

declare var console: ConsoleLike;
declare function setTimeout(callback: (...args: unknown[]) => void, ms?: number): unknown;
declare function clearTimeout(id: unknown): void;
declare var AbortSignal: {
  prototype: AbortSignalLike;
};
type AbortSignal = AbortSignalLike;
