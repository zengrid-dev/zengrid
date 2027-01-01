import type { Zengrid } from './grid-core';

/** Attach a per-grid feature after render. Managers may own their own cleanup. */
export type GridExtension =
  | ((grid: Zengrid) => void | (() => void) | { detach(): void } | { destroy(): void })
  | { attach(grid: Zengrid): void; detach(): void };

/** Identity is the manager or factory reference. Release in reverse installation order. */
export function createGridExtensions(grid: Zengrid) {
  const active = new Map<GridExtension, (() => void) | undefined>();

  function release(entries: GridExtension[]) {
    const errors: unknown[] = [];
    for (const entry of entries.reverse()) {
      const off = active.get(entry);
      active.delete(entry);
      try {
        off?.();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw errors[0];
  }

  function update(next: readonly GridExtension[] = []) {
    const wanted = new Set(next);
    release([...active.keys()].filter((entry) => !wanted.has(entry)));
    const added: GridExtension[] = [];
    try {
      for (const extension of wanted) {
        if (active.has(extension)) continue;
        added.push(extension);
        if (typeof extension !== 'function') {
          active.set(extension, () => extension.detach());
          extension.attach(grid);
          continue;
        }
        const handle = extension(grid);
        if (typeof handle === 'function') active.set(extension, handle);
        else if (handle && 'detach' in handle) active.set(extension, () => handle.detach());
        else active.set(extension, handle ? () => handle.destroy() : undefined);
      }
    } catch (error) {
      try {
        release(added);
      } catch (cleanup) {
        throw Object.assign(new Error('Extension setup and rollback failed'), { error, cleanup });
      }
      throw error;
    }
  }

  return { update, dispose: () => release([...active.keys()]) };
}
