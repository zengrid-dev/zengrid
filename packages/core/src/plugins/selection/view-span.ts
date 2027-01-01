/**
 * Shared view-span → source-run mapping for range selection.
 *
 * The grid renders rows in VIEW order (after sort/filter) while selection
 * ranges are stored in SOURCE (data) indices so they survive pipeline changes.
 * A shift-selected span is defined by what the user sees: every view row
 * between the anchor and the focus, inclusive. Because view order differs from
 * source order, the span's source indices are generally non-contiguous, so the
 * span is stored as one range per contiguous source run instead of a single
 * interval between the two endpoints.
 */

export interface DataRowRun {
  startRow: number;
  endRow: number;
}

/** An anchor recorded at interaction time, in both coordinate spaces. */
export interface ViewAnchor {
  viewRow: number;
  dataRow: number;
  col: number;
}

/**
 * Map an inclusive view-row span to the minimal sequence of contiguous
 * source-index runs, in view order. With no view mapping (unsorted,
 * unfiltered) the result is a single run.
 */
export function viewSpanToDataRuns(
  viewIndices: number[] | undefined,
  fromViewRow: number,
  toViewRow: number
): DataRowRun[] {
  const lo = Math.min(fromViewRow, toViewRow);
  const hi = Math.max(fromViewRow, toViewRow);
  const runs: DataRowRun[] = [];
  for (let viewRow = lo; viewRow <= hi; viewRow++) {
    const dataRow = viewIndices?.[viewRow] ?? viewRow;
    const last = runs[runs.length - 1];
    if (last && dataRow === last.endRow + 1) {
      last.endRow = dataRow;
    } else {
      runs.push({ startRow: dataRow, endRow: dataRow });
    }
  }
  return runs;
}

/**
 * Resolve an anchor's current view row: re-locate its data row in the
 * (possibly re-sorted/re-filtered) view, falling back to the recorded view
 * position when the row is not currently displayed.
 */
export function resolveAnchorViewRow(
  viewIndices: number[] | undefined,
  anchor: ViewAnchor
): number {
  if (!viewIndices) return anchor.viewRow;
  const viewRow = viewIndices.indexOf(anchor.dataRow);
  return viewRow >= 0 ? viewRow : anchor.viewRow;
}
