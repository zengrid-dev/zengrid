import { encodeRowKey } from '../types';
import type { Patch, PatchFilter, PatchStats } from './patch-types';

/** Filter an iterable of patches using PatchFilter criteria. */
export function filterPatches(patches: Iterable<Patch>, filter?: PatchFilter): Patch[] {
  if (!filter) return Array.from(patches);
  const targetRowKey = filter.rowKey ?? (filter.rowId !== undefined ? encodeRowKey(filter.rowId) : undefined);
  const statuses = filter.status
    ? new Set(Array.isArray(filter.status) ? filter.status : [filter.status])
    : null;
  const out: Patch[] = [];
  for (const p of patches) {
    if (targetRowKey !== undefined && p.rowKey !== targetRowKey) continue;
    if (filter.field !== undefined && p.field !== filter.field) continue;
    if (filter.batchId !== undefined && p.batchId !== filter.batchId) continue;
    if (filter.origin !== undefined && p.origin !== filter.origin) continue;
    if (statuses && !statuses.has(p.status)) continue;
    if (filter.minConfidence !== undefined && (p.confidence ?? 0) < filter.minConfidence) continue;
    out.push(p);
  }
  return out;
}

/** Compute aggregate counts across all patches in a PatchOverlay. */
export function computePatchStats(patches: ReadonlyMap<string, Patch>): PatchStats {
  let pending = 0, accepted = 0, rejected = 0, error = 0, conflict = 0, committed = 0;
  const dirtyRows = new Set<string>();
  for (const p of patches.values()) {
    switch (p.status) {
      case 'pending': pending++; dirtyRows.add(p.rowKey); break;
      case 'accepted': accepted++; dirtyRows.add(p.rowKey); break;
      case 'rejected': rejected++; break;
      case 'error': error++; dirtyRows.add(p.rowKey); break;
      case 'conflict': conflict++; dirtyRows.add(p.rowKey); break;
      case 'committed': committed++; break;
    }
  }
  return { total: patches.size, pending, accepted, rejected, error, conflict, committed, dirtyRowCount: dirtyRows.size };
}
