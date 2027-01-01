import { batch, computed, effect, signal, type ReadonlySignal, type Signal } from '@preact/signals-core';
import type { Patch, PatchStats } from '../patch/patch-types';
import type { BranchNode, Checkpoint } from '../transaction/tx-types';

export interface EngineStoreSnapshot {
  readonly revision: number;
  readonly activeBranchId: string;
  readonly rowCount: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly stats: PatchStats;
  readonly changes: readonly Patch[];
  readonly checkpoints: readonly Checkpoint[];
  readonly branches: readonly BranchNode[];
}

/**
 * Per-engine reactive store backed by `@preact/signals-core`.
 * Every signal, computed, and effect disposer is scoped strictly to this
 * instance ID — zero module-global shared state, safe for SSR and multi-grid.
 */
export class EngineStore {
  readonly instanceId: string;
  readonly revision: Signal<number>;
  readonly activeBranchId: Signal<string>;
  readonly rowCount: Signal<number>;
  readonly canUndo: Signal<boolean>;
  readonly canRedo: Signal<boolean>;
  readonly changes: Signal<readonly Patch[]>;
  readonly checkpoints: Signal<readonly Checkpoint[]>;
  readonly branches: Signal<readonly BranchNode[]>;

  readonly pendingCount: ReadonlySignal<number>;
  readonly acceptedCount: ReadonlySignal<number>;
  readonly rejectedCount: ReadonlySignal<number>;
  readonly errorCount: ReadonlySignal<number>;
  readonly conflictCount: ReadonlySignal<number>;
  readonly committedCount: ReadonlySignal<number>;
  readonly dirtyRowCount: ReadonlySignal<number>;
  readonly isDirty: ReadonlySignal<boolean>;
  readonly proposals: ReadonlySignal<readonly Patch[]>;
  readonly errors: ReadonlySignal<readonly Patch[]>;
  readonly conflicts: ReadonlySignal<readonly Patch[]>;

  private readonly statsSignal: Signal<PatchStats>;
  private readonly disposers = new Set<() => void>();
  private disposed = false;

  constructor(instanceId: string) {
    this.instanceId = instanceId;
    this.revision = signal(0);
    this.activeBranchId = signal('main');
    this.rowCount = signal(0);
    this.canUndo = signal(false);
    this.canRedo = signal(false);
    this.changes = signal<readonly Patch[]>([]);
    this.checkpoints = signal<readonly Checkpoint[]>([]);
    this.branches = signal<readonly BranchNode[]>([]);
    this.statsSignal = signal<PatchStats>({
      total: 0,
      pending: 0,
      accepted: 0,
      rejected: 0,
      error: 0,
      conflict: 0,
      committed: 0,
      dirtyRowCount: 0,
    });

    this.pendingCount = computed(() => this.statsSignal.value.pending);
    this.acceptedCount = computed(() => this.statsSignal.value.accepted);
    this.rejectedCount = computed(() => this.statsSignal.value.rejected);
    this.errorCount = computed(() => this.statsSignal.value.error);
    this.conflictCount = computed(() => this.statsSignal.value.conflict);
    this.committedCount = computed(() => this.statsSignal.value.committed);
    this.dirtyRowCount = computed(() => this.statsSignal.value.dirtyRowCount);
    this.isDirty = computed(() => this.statsSignal.value.dirtyRowCount > 0);
    this.proposals = computed(() =>
      this.changes.value.filter((p) => p.status === 'pending' || p.status === 'accepted')
    );
    this.errors = computed(() => this.changes.value.filter((p) => p.status === 'error'));
    this.conflicts = computed(() => this.changes.value.filter((p) => p.status === 'conflict'));
  }

  /** Atomically push a snapshot of engine state into this instance's signals. */
  sync(snapshot: EngineStoreSnapshot): void {
    if (this.disposed) return;
    batch(() => {
      this.revision.value = snapshot.revision;
      this.activeBranchId.value = snapshot.activeBranchId;
      this.rowCount.value = snapshot.rowCount;
      this.canUndo.value = snapshot.canUndo;
      this.canRedo.value = snapshot.canRedo;
      this.statsSignal.value = snapshot.stats;
      this.changes.value = snapshot.changes;
      this.checkpoints.value = snapshot.checkpoints;
      this.branches.value = snapshot.branches;
    });
  }

  /** Register a scoped reactive effect that is disposed when this engine tears down. */
  effect(fn: () => void | (() => void)): () => void {
    if (this.disposed) {
      throw new Error(`EngineStore "${this.instanceId}" has been disposed`);
    }
    const dispose = effect(fn);
    this.disposers.add(dispose);
    return () => {
      if (this.disposers.delete(dispose)) dispose();
    };
  }

  get activeEffectCount(): number {
    return this.disposers.size;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  /** Tear down all scoped effects and mark store disposed (safe to call twice). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const d of this.disposers) d();
    this.disposers.clear();
  }
}

export function createEngineStore(instanceId: string): EngineStore {
  return new EngineStore(instanceId);
}
