import type { PatchOverlay } from '../patch/patch-overlay';
import type { SerializedPatchOverlay } from '../patch/patch-types';
import type { BranchNode, Checkpoint } from './tx-types';

export interface BranchStateSnapshot {
  readonly overlaySnapshot: SerializedPatchOverlay;
  readonly undoStack: readonly string[];
  readonly redoStack: readonly string[];
  readonly lastBatchId: string | null;
}

/**
 * Time-travel Checkpoint & DAG Branching manager ("what-if" scenarios).
 * Each branch isolates its overlay snapshot, undo/redo stacks, and
 * parentBatchId cursor so switching branches never leaks state.
 */
export class BranchDagManager {
  private readonly branches = new Map<string, BranchNode>();
  private readonly branchStates = new Map<string, BranchStateSnapshot>();
  private readonly checkpoints = new Map<string, Checkpoint>();
  private activeBranch = 'main';
  private lastCheckpointByBranch = new Map<string, string>();
  private seq = 0;

  constructor() {
    this.branches.set('main', {
      id: 'main',
      name: 'main',
      parentBranchId: null,
      baseCheckpointId: null,
      createdAt: Date.now(),
    });
  }

  get activeBranchId(): string { return this.activeBranch; }
  listBranches(): readonly BranchNode[] { return Array.from(this.branches.values()); }

  listCheckpoints(branchId?: string): readonly Checkpoint[] {
    const all = Array.from(this.checkpoints.values());
    return branchId ? all.filter((c) => c.branchId === branchId) : all;
  }

  createCheckpoint(
    overlay: PatchOverlay,
    txCursor: number,
    stacks: { undoStack: readonly string[]; redoStack: readonly string[]; lastBatchId: string | null },
    label?: string,
    meta?: Record<string, unknown>
  ): Checkpoint {
    const id = `cp-${++this.seq}`;
    const parentCheckpointId = this.lastCheckpointByBranch.get(this.activeBranch) ?? null;
    const cp: Checkpoint = {
      id,
      label: label ?? id,
      branchId: this.activeBranch,
      parentCheckpointId,
      txCursor,
      timestamp: Date.now(),
      ...(meta ? { meta: { ...meta } } : {}),
      overlaySnapshot: overlay.serialize(),
      undoStack: [...stacks.undoStack],
      redoStack: [...stacks.redoStack],
      lastBatchId: stacks.lastBatchId,
    };
    this.checkpoints.set(id, cp);
    this.lastCheckpointByBranch.set(this.activeBranch, id);
    return cp;
  }

  restoreCheckpoint(
    checkpointId: string,
    overlay: PatchOverlay,
    currentStacks: { undoStack: readonly string[]; redoStack: readonly string[]; lastBatchId: string | null }
  ): Checkpoint {
    const cp = this.checkpoints.get(checkpointId);
    if (!cp) throw new Error(`Unknown checkpoint "${checkpointId}"`);
    this.branchStates.set(this.activeBranch, {
      overlaySnapshot: overlay.serialize(),
      undoStack: [...currentStacks.undoStack],
      redoStack: [...currentStacks.redoStack],
      lastBatchId: currentStacks.lastBatchId,
    });
    this.activeBranch = cp.branchId;
    overlay.restore(cp.overlaySnapshot);
    this.branchStates.set(cp.branchId, {
      overlaySnapshot: cp.overlaySnapshot,
      undoStack: [...cp.undoStack],
      redoStack: [...cp.redoStack],
      lastBatchId: cp.lastBatchId,
    });
    return cp;
  }

  createBranch(
    name: string,
    overlay: PatchOverlay,
    txCursor: number,
    stacks: { undoStack: readonly string[]; redoStack: readonly string[]; lastBatchId: string | null },
    fromCheckpointId?: string
  ): BranchNode {
    const id = `br-${++this.seq}`;
    let baseCp: Checkpoint | undefined;
    if (fromCheckpointId) {
      baseCp = this.checkpoints.get(fromCheckpointId);
      if (!baseCp) throw new Error(`Unknown checkpoint "${fromCheckpointId}"`);
    } else {
      baseCp = this.createCheckpoint(overlay, txCursor, stacks, `base:${name}`);
    }
    const node: BranchNode = {
      id,
      name,
      parentBranchId: baseCp.branchId,
      baseCheckpointId: baseCp.id,
      createdAt: Date.now(),
    };
    this.branches.set(id, node);
    this.branchStates.set(id, {
      overlaySnapshot: baseCp.overlaySnapshot,
      undoStack: [...baseCp.undoStack],
      redoStack: [...baseCp.redoStack],
      lastBatchId: baseCp.lastBatchId,
    });
    this.lastCheckpointByBranch.set(id, baseCp.id);
    return node;
  }

  checkoutBranch(
    branchId: string,
    overlay: PatchOverlay,
    currentStacks: { undoStack: readonly string[]; redoStack: readonly string[]; lastBatchId: string | null }
  ): { node: BranchNode; state: BranchStateSnapshot | null } {
    const node = this.branches.get(branchId);
    if (!node) throw new Error(`Unknown branch "${branchId}"`);
    if (branchId === this.activeBranch) {
      return {
        node,
        state: {
          overlaySnapshot: overlay.serialize(),
          undoStack: [...currentStacks.undoStack],
          redoStack: [...currentStacks.redoStack],
          lastBatchId: currentStacks.lastBatchId,
        },
      };
    }
    this.branchStates.set(this.activeBranch, {
      overlaySnapshot: overlay.serialize(),
      undoStack: [...currentStacks.undoStack],
      redoStack: [...currentStacks.redoStack],
      lastBatchId: currentStacks.lastBatchId,
    });
    this.activeBranch = branchId;
    const state = this.branchStates.get(branchId) ?? null;
    if (state) overlay.restore(state.overlaySnapshot);
    else overlay.clear();
    return { node, state };
  }

  reset(activeBranchId: string, overlay: PatchOverlay): void {
    this.branches.clear();
    this.branchStates.clear();
    this.checkpoints.clear();
    this.lastCheckpointByBranch.clear();
    this.seq = 0;
    const now = Date.now();
    this.branches.set('main', {
      id: 'main', name: 'main', parentBranchId: null, baseCheckpointId: null, createdAt: now,
    });
    if (activeBranchId && activeBranchId !== 'main') {
      this.branches.set(activeBranchId, {
        id: activeBranchId, name: activeBranchId, parentBranchId: 'main', baseCheckpointId: null, createdAt: now,
      });
    }
    this.activeBranch = activeBranchId || 'main';
    this.branchStates.set(this.activeBranch, {
      overlaySnapshot: overlay.serialize(),
      undoStack: [],
      redoStack: [],
      lastBatchId: null,
    });
  }
}
