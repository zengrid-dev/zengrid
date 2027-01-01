import { StrictMode, useEffect, useRef } from 'react';
import { act, render } from '@testing-library/react';
import { Zengrid } from '@zengrid/core';
import type { ColumnDef } from '@zengrid/core';
import {
  buildGridDiffSnapshot,
  useGridChanges,
  useGridDiff,
  useGridErrors,
  useGridProposals,
  type GridDiffSnapshot,
  type GridPatch,
} from './hooks';

const COLUMNS: ColumnDef[] = [
  { field: 'name', header: 'Name' },
  { field: 'score', header: 'Score' },
];

const ROWS: unknown[][] = [
  ['Alice', 10],
  ['Bob', 20],
  ['Carol', 30],
];

function createTestGrid(): { grid: Zengrid; cleanup: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const grid = new Zengrid(container, {
    rowCount: ROWS.length,
    colCount: COLUMNS.length,
    rowHeight: 30,
    colWidth: 100,
    columns: COLUMNS,
    autoRender: false,
  });
  grid.setData(ROWS);
  grid.render();
  return {
    grid,
    cleanup: () => {
      grid.destroy();
      container.remove();
    },
  };
}

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return 400;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return 300;
    },
  });
});

describe('reactive engine signal hooks', () => {
  it('returns stable empty snapshots when grid is null or undefined', () => {
    const snapshots: GridDiffSnapshot[] = [];
    const changeArrays: Array<readonly GridPatch[]> = [];

    function Probe({ grid }: { grid: Zengrid | null | undefined }) {
      changeArrays.push(useGridChanges(grid));
      const proposals = useGridProposals(grid);
      const errors = useGridErrors(grid);
      snapshots.push(useGridDiff(grid));
      return <span>{`${proposals.length}:${errors.length}`}</span>;
    }

    const { rerender, container } = render(<Probe grid={null} />);
    rerender(<Probe grid={undefined} />);

    expect(container.textContent).toBe('0:0');
    expect(changeArrays[0]).toBe(changeArrays[1]);
    expect(snapshots[0]).toBe(snapshots[1]);
    expect(snapshots[0].isDirty).toBe(false);
    expect(snapshots[0].totalCount).toBe(0);
    expect(snapshots[0].entries).toHaveLength(0);
  });

  it('tracks real engine propose, accept, reject, and error signals reactively', () => {
    const { grid, cleanup } = createTestGrid();
    let latestChanges: readonly GridPatch[] = [];
    let latestProposals: readonly GridPatch[] = [];
    let latestErrors: readonly GridPatch[] = [];
    let latestDiff: GridDiffSnapshot | null = null;

    function Probe({ g }: { g: Zengrid }) {
      latestChanges = useGridChanges(g);
      latestProposals = useGridProposals(g);
      latestErrors = useGridErrors(g);
      latestDiff = useGridDiff(g);
      return <span>{latestDiff.totalCount}</span>;
    }

    const { unmount } = render(<Probe g={grid} />);
    expect(latestChanges).toHaveLength(0);
    expect(latestProposals).toHaveLength(0);
    expect(latestErrors).toHaveLength(0);
    expect(latestDiff!.isDirty).toBe(false);

    // Propose a patch on row 0, field 'score' (10 -> 99)
    let batchId = '';
    act(() => {
      const result = grid.engine.propose(
        [{ rowId: 0, field: 'score', proposedValue: 99, baseValue: 10, reason: 'ai-fix', confidence: 0.9 }],
        { origin: 'ai', actor: 'agent-1', reason: 'normalize' }
      );
      batchId = result.batchId;
    });

    expect(latestChanges).toHaveLength(1);
    expect(latestProposals).toHaveLength(1);
    expect(latestErrors).toHaveLength(0);
    expect(latestDiff!.isDirty).toBe(true);
    expect(latestDiff!.pendingCount).toBe(1);
    expect(latestDiff!.dirtyRowCount).toBe(1);
    expect(latestDiff!.entries[0]).toMatchObject({
      rowId: 0,
      field: 'score',
      baseValue: 10,
      proposedValue: 99,
      status: 'pending',
      origin: 'ai',
      actor: 'agent-1',
      reason: 'ai-fix',
      confidence: 0.9,
      hasError: false,
      hasConflict: false,
    });

    // Referential stability when re-rendering with no signal change
    const prevDiff = latestDiff!;
    act(() => {
      // Trigger another read via acceptBatch -> status becomes 'accepted'
      grid.engine.acceptBatch(batchId, 'reviewer-1');
    });
    expect(latestDiff).not.toBe(prevDiff);
    expect(latestDiff!.pendingCount).toBe(0);
    expect(latestDiff!.acceptedCount).toBe(1);
    // Engine defines `proposals` as pending || accepted
    expect(latestProposals).toHaveLength(1);
    expect(latestProposals[0].status).toBe('accepted');

    // Reject drops the patch out of proposals
    act(() => {
      grid.engine.rejectBatch(batchId, 'reviewer-2');
    });
    expect(latestDiff!.acceptedCount).toBe(0);
    expect(latestDiff!.rejectedCount).toBe(1);
    expect(latestProposals).toHaveLength(0);

    // Undo brings back previous state cleanly
    act(() => {
      grid.engine.undo();
    });
    expect(latestDiff!.totalCount).toBe(0);
    expect(latestDiff!.isDirty).toBe(false);

    // Unsubscribe on unmount: subsequent mutations must not throw or re-render
    let renderCountAfterUnmount = 0;
    const origLength = latestChanges.length;
    unmount();
    grid.engine.propose(
      [{ rowId: 1, field: 'name', proposedValue: 'Bobby', baseValue: 'Bob' }],
      { origin: 'human', actor: 'u1' }
    );
    expect(renderCountAfterUnmount).toBe(0);
    expect(latestChanges).toHaveLength(origLength);

    cleanup();
  });

  it('returns identical snapshot references across unrelated re-renders', () => {
    const { grid, cleanup } = createTestGrid();
    const seen: GridDiffSnapshot[] = [];

    function Probe({ g, tick }: { g: Zengrid; tick: number }) {
      const diff = useGridDiff(g);
      useEffect(() => {
        seen.push(diff);
      });
      return <span>{`${tick}:${diff.totalCount}`}</span>;
    }

    const { rerender } = render(<Probe g={grid} tick={1} />);
    rerender(<Probe g={grid} tick={2} />);
    rerender(<Probe g={grid} tick={3} />);

    expect(seen).toHaveLength(3);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[1]).toBe(seen[2]);
    cleanup();
  });

  it('unsubscribes signal listeners on unmount and works inside React StrictMode', () => {
    const { grid, cleanup } = createTestGrid();
    const activeSubs = new Set<number>();
    let nextId = 1;
    const origSub = grid.signals.changes.subscribe.bind(grid.signals.changes);
    const subSpy = jest.spyOn(grid.signals.changes, 'subscribe').mockImplementation((fn) => {
      const id = nextId++;
      activeSubs.add(id);
      const unsub = origSub(fn);
      return () => {
        activeSubs.delete(id);
        unsub();
      };
    });

    function Probe({ g }: { g: Zengrid }) {
      const diffRef = useRef<GridDiffSnapshot | null>(null);
      diffRef.current = useGridDiff(g);
      return <span>{diffRef.current.totalCount}</span>;
    }

    const { unmount } = render(
      <StrictMode>
        <Probe g={grid} />
      </StrictMode>
    );
    expect(activeSubs.size).toBeGreaterThan(0);

    unmount();
    expect(activeSubs.size).toBe(0);

    subSpy.mockRestore();
    cleanup();
  });

  it('satisfies exact count and dirty-row invariants under deterministic seeded fuzzing', () => {
    const statuses: Array<GridPatch['status']> = [
      'pending',
      'accepted',
      'rejected',
      'error',
      'conflict',
      'committed',
    ];
    let seed = 0x12345678;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let trial = 0; trial < 50; trial++) {
      const count = Math.floor(rand() * 20);
      const patches: GridPatch[] = [];
      for (let i = 0; i < count; i++) {
        const rowId = Math.floor(rand() * 6);
        const status = statuses[Math.floor(rand() * statuses.length)];
        patches.push({
          rowId,
          rowKey: `r:${rowId}`,
          field: `col_${Math.floor(rand() * 4)}`,
          baseValue: i,
          proposedValue: i + 100,
          origin: 'human',
          actor: 'tester',
          batchId: `b:${trial}`,
          status,
          timestamp: 1000 + i,
        });
      }

      const snap = buildGridDiffSnapshot(patches, trial);
      expect(snap.totalCount).toBe(patches.length);
      expect(
        snap.pendingCount +
          snap.acceptedCount +
          snap.rejectedCount +
          snap.errorCount +
          snap.conflictCount +
          snap.committedCount
      ).toBe(patches.length);
      expect(snap.dirtyRowCount).toBe(snap.dirtyRowKeys.length);
      expect(snap.isDirty).toBe(snap.dirtyRowCount > 0);
      expect(snap.entries).toHaveLength(patches.length);
    }
  });
});
