import type { GridStore, GridApi } from '../reactive/types';

interface EventEmitterLike {
  emit(event: string, data: unknown): void;
}

export class GridApiImpl implements GridApi {
  private registering?: string[];
  private namespaces = new Map<string, Record<string, Function>>();

  constructor(
    private store: GridStore,
    private eventEmitter: EventEmitterLike
  ) {}

  register(namespace: string, methods: Record<string, Function>): void {
    if (this.namespaces.has(namespace)) {
      throw new Error(`Namespace "${namespace}" already registered`);
    }
    this.namespaces.set(namespace, methods);
    this.registering?.push(namespace);
  }

  exec(action: string, ...args: unknown[]): void | { undo: () => void } {
    return this.store.exec(action, ...args);
  }

  fireEvent(name: string, data: unknown): void {
    this.eventEmitter.emit(name, data);
  }

  getMethod(namespace: string, method: string): ((...args: unknown[]) => any) | undefined {
    return this.namespaces.get(namespace)?.[method] as ((...args: unknown[]) => any) | undefined;
  }

  /** Track only namespaces installed by this setup, even when setup nests. */
  captureRegistrations<T>(names: string[], setup: () => T): T {
    const parent = this.registering;
    this.registering = names;
    try {
      return setup();
    } finally {
      this.registering = parent;
    }
  }

  unregister(namespace: string): void {
    this.namespaces.delete(namespace);
  }

  getNamespaces(): string[] {
    return Array.from(this.namespaces.keys());
  }
}
