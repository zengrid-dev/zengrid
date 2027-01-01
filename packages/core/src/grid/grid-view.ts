import type { GridOptions } from '../types';
import type { Zengrid } from './grid-core';

function options(grid: Zengrid): GridOptions {
  return grid.getGridApi().getMethod('options', 'getSnapshot')!();
}

/** Compare physical bindings, allowing fresh but equivalent declarative column arrays. */
export function compatibleColumns(a: GridOptions['columns'], b: GridOptions['columns']) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.length === b.length &&
      a.every(
        (column, index) =>
          column.field === b[index].field &&
          column.sourceIndex === b[index].sourceIndex &&
          column.valueGetter === b[index].valueGetter &&
          column.valueSetter === b[index].valueSetter
      ))
  );
}

/** A one-shot handoff. Destroy the old grid before restoring the same frontend dataset. */
export function captureGridView(grid: Zengrid, sameColumns = true) {
  const view = sameColumns ? grid.state.getSnapshot() : null;
  const active = grid.selection.getActive();
  const ranges = grid.selection.getRanges();
  const scroll = grid.scroll.getPosition();
  const quick = grid.filter.getQuick();
  const page = grid.pagination.getCurrentPage();
  const frontend = grid.getDataMode() === 'frontend';
  const data = grid.getStore().get('rows.raw');
  const config = options(grid);
  const engine = grid.engine.serialize();
  const tx = grid.engine.tx;
  const history = grid.getGridApi().getMethod('undoRedo', 'capture')?.();
  let restored = false;

  return (next: Zengrid) => {
    if (restored) throw new Error('Grid view has already been restored');
    restored = true;
    const target = options(next);
    if (!view || !compatibleColumns(config.columns, target.columns)) return;
    if (
      data === next.getStore().get('rows.raw') &&
      config.schema === target.schema &&
      config.getRowId === target.getRowId &&
      config.getRowVersion === target.getRowVersion &&
      config.instanceId === target.instanceId &&
      frontend
    ) {
      next.engine.restore(engine);
      next.engine.tx.resumeHistory(tx);
      if (history) next.getGridApi().getMethod('undoRedo', 'resume')?.(history);
    }
    next.state.applySnapshot(view);
    if (quick?.query) next.filter.setQuick(quick.query, quick.columns ?? undefined);
    if (page) next.pagination.goTo(page);
    for (const r of ranges) {
      next.selection.selectRange(r.startRow, r.startCol, r.endRow, r.endCol, true);
    }
    if (active) next.selection.setActive(active);
    const element = next.scroll.getElement();
    if (element) {
      element.scrollLeft = scroll.left;
      element.scrollTop = scroll.top;
    }
  };
}
