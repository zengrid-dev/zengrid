import type { ClipboardManagerOptions, ClipboardCellEdit } from './clipboard-types';
import { ClipboardCodec } from './clipboard-codec';
import type { CellRange } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';

export class ClipboardData extends ClipboardCodec {
  protected toSourceCell?: ClipboardManagerOptions['toSourceCell'];
  protected events?: EventEmitter<GridEvents>;
  protected getValue: (row: number, col: number) => any;
  protected setValue: (row: number, col: number, value: any) => void;
  protected setBatch?: (edits: ReadonlyArray<ClipboardCellEdit>, kind: 'paste' | 'cut') => void;
  protected deleteValue?: (row: number, col: number) => void;
  protected includeHeaders: boolean;
  protected getColumnHeader?: (col: number) => string;
  protected getRowCount?: () => number;
  protected getColumnCount?: () => number;

  constructor(options: ClipboardManagerOptions) {
    super();
    this.events = options.events;
    this.toSourceCell = options.toSourceCell;
    this.getValue = options.getValue;
    this.setValue = options.setValue;
    this.setBatch = options.setBatch;
    this.deleteValue = options.deleteValue;
    this.includeHeaders = options.includeHeaders ?? false;
    this.getColumnHeader = options.getColumnHeader;
    this.getRowCount = options.getRowCount;
    this.getColumnCount = options.getColumnCount;
  }

  /**
   * Clamp a range's end bounds to the real grid dimensions. Whole-row and
   * whole-column selections carry MAX_SAFE_INTEGER sentinels; iterating those
   * literally would freeze the UI and overflow array lengths.
   */
  protected clampRange(range: CellRange): CellRange {
    const startRow = Math.max(0, range.startRow);
    const startCol = Math.max(0, range.startCol);
    let endRow = range.endRow;
    let endCol = range.endCol;
    if (this.getRowCount) endRow = Math.min(endRow, this.getRowCount() - 1);
    if (this.getColumnCount) endCol = Math.min(endCol, this.getColumnCount() - 1);
    return { startRow, startCol, endRow, endCol };
  }

  /**
   * Extract a copyable matrix from one or more ranges. All ranges are projected
   * onto their combined bounding box; a cell that falls outside every selected
   * range is emitted empty. A single dense range reduces to that rectangle, so
   * discontiguous multi-selections copy with their relative layout preserved
   * (Excel/Sheets behaviour).
   */
  protected extractData(rawRanges: CellRange[]): any[][] {
    const ranges = rawRanges.map((r) => this.clampRange(r));

    let minRow = Infinity;
    let maxRow = -Infinity;
    let minCol = Infinity;
    let maxCol = -Infinity;
    const rangesByRow = new Map<number, Array<[number, number]>>();
    for (const r of ranges) {
      if (r.startRow > r.endRow || r.startCol > r.endCol) continue;
      if (r.startRow < minRow) minRow = r.startRow;
      if (r.endRow > maxRow) maxRow = r.endRow;
      if (r.startCol < minCol) minCol = r.startCol;
      if (r.endCol > maxCol) maxCol = r.endCol;
      for (let row = r.startRow; row <= r.endRow; row++) {
        let spans = rangesByRow.get(row);
        if (!spans) {
          spans = [];
          rangesByRow.set(row, spans);
        }
        spans.push([r.startCol, r.endCol]);
      }
    }
    if (minRow > maxRow || minCol > maxCol) return [];

    const inRowSpans = (spans: Array<[number, number]> | undefined, col: number): boolean => {
      if (!spans) return false;
      for (const [start, end] of spans) {
        if (col >= start && col <= end) return true;
      }
      return false;
    };

    const data: any[][] = [];

    // Include headers if requested
    if (this.includeHeaders && this.getColumnHeader) {
      const headers: any[] = [];
      for (let col = minCol; col <= maxCol; col++) {
        headers.push(this.getColumnHeader(col));
      }
      data.push(headers);
    }

    // Extract cell values across the bounding box
    for (let row = minRow; row <= maxRow; row++) {
      const spans = rangesByRow.get(row);
      const rowData: any[] = [];
      for (let col = minCol; col <= maxCol; col++) {
        rowData.push(inRowSpans(spans, col) ? this.getValue(row, col) : null);
      }
      data.push(rowData);
    }

    return data;
  }

  /**
   * Paste data at target location, clamped to grid bounds and batched when supported.
   */
  protected pasteData(data: any[][], targetRow: number, targetCol: number): void {
    const maxRow = this.getRowCount ? this.getRowCount() - 1 : Infinity;
    const maxCol = this.getColumnCount ? this.getColumnCount() - 1 : Infinity;
    const edits: ClipboardCellEdit[] = [];

    for (let i = 0; i < data.length; i++) {
      const rowIdx = targetRow + i;
      if (rowIdx < 0 || rowIdx > maxRow) continue;
      const row = data[i];
      for (let j = 0; j < row.length; j++) {
        const colIdx = targetCol + j;
        if (colIdx < 0 || colIdx > maxCol) continue;
        edits.push({ row: rowIdx, col: colIdx, value: row[j] });
      }
    }

    const cell = this.toSourceCell?.(targetRow, targetCol) ?? { row: targetRow, col: targetCol };
    if (this.setBatch) {
      this.setBatch(edits, 'paste');
    } else {
      for (const edit of edits) {
        this.setValue(edit.row, edit.col, edit.value);
      }
    }

    // Emit event
    if (this.events) {
      this.events.emit('paste', {
        cell,
        data: this.toTSV(data),
      });
    }
  }
}
