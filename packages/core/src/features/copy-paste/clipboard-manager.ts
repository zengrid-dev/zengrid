import type { CellRange } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { GridEvents } from '../../events/grid-events';
import { parseTSV, serializeTSV } from './tsv-codec';

export interface ClipboardCellEdit {
  readonly row: number;
  readonly col: number;
  readonly value: any;
}

/**
 * Clipboard manager options
 */
export interface ClipboardManagerOptions {
  /**
   * Event emitter for grid events
   */
  events?: EventEmitter<GridEvents>;

  /**
   * Callback to get cell value
   */
  getValue: (row: number, col: number) => any;

  /**
   * Callback to set cell value
   */
  setValue: (row: number, col: number, value: any) => void;

  /**
   * Optional batch callback invoked once per paste/cut gesture.
   * Allows routing an entire clipboard gesture through one engine/undo batch.
   */
  setBatch?: (edits: ReadonlyArray<ClipboardCellEdit>, kind: 'paste' | 'cut') => void;

  /**
   * Callback to delete cell value
   */
  deleteValue?: (row: number, col: number) => void;

  /**
   * Include headers in copy
   * @default false
   */
  includeHeaders?: boolean;

  /**
   * Callback to get column header
   */
  getColumnHeader?: (col: number) => string;

  /**
   * Callback to get the total row count. Used to clamp whole-row/column
   * selections (which use MAX_SAFE_INTEGER sentinels) to real bounds.
   */
  getRowCount?: () => number;

  /**
   * Callback to get the total column count. Used to clamp whole-row/column
   * selections (which use MAX_SAFE_INTEGER sentinels) to real bounds.
   */
  getColumnCount?: () => number;
}

/**
 * ClipboardManager - Handles copy/cut/paste operations
 *
 * Supports multiple formats:
 * - text/plain: TSV (tab-separated values)
 * - text/html: HTML table format
 *
 * Compatible with Excel and Google Sheets.
 *
 * @example
 * ```typescript
 * const clipboard = new ClipboardManager({
 *   getValue: (row, col) => data[row][col],
 *   setValue: (row, col, value) => { data[row][col] = value; },
 * });
 *
 * // Copy selection
 * await clipboard.copy([
 *   { startRow: 0, startCol: 0, endRow: 2, endCol: 2 },
 * ]);
 *
 * // Paste at location
 * await clipboard.paste(5, 0);
 * ```
 */
export class ClipboardManager {
  private events?: EventEmitter<GridEvents>;
  private getValue: (row: number, col: number) => any;
  private setValue: (row: number, col: number, value: any) => void;
  private setBatch?: (edits: ReadonlyArray<ClipboardCellEdit>, kind: 'paste' | 'cut') => void;
  private deleteValue?: (row: number, col: number) => void;
  private includeHeaders: boolean;
  private getColumnHeader?: (col: number) => string;
  private getRowCount?: () => number;
  private getColumnCount?: () => number;

  constructor(options: ClipboardManagerOptions) {
    this.events = options.events;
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
  private clampRange(range: CellRange): CellRange {
    const startRow = Math.max(0, range.startRow);
    const startCol = Math.max(0, range.startCol);
    let endRow = range.endRow;
    let endCol = range.endCol;
    if (this.getRowCount) endRow = Math.min(endRow, this.getRowCount() - 1);
    if (this.getColumnCount) endCol = Math.min(endCol, this.getColumnCount() - 1);
    return { startRow, startCol, endRow, endCol };
  }

  /**
   * Copy selected ranges to clipboard.
   * Returns `true` if clipboard write succeeded, `false` otherwise.
   */
  async copy(ranges: CellRange[]): Promise<boolean> {
    if (ranges.length === 0) return false;

    const data = this.extractData(ranges);
    const tsvText = this.toTSV(data);
    const htmlText = this.toHTML(data);

    let copied = false;
    try {
      // Write to clipboard with multiple formats
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([tsvText], { type: 'text/plain' }),
          'text/html': new Blob([htmlText], { type: 'text/html' }),
        }),
      ]);
      copied = true;
    } catch (error) {
      console.error('Failed to copy to clipboard:', error);

      // Fallback to older API
      try {
        await navigator.clipboard.writeText(tsvText);
        copied = true;
      } catch (fallbackError) {
        console.error('Fallback copy also failed:', fallbackError);
      }
    }

    if (copied && this.events) {
      this.events.emit('copy', {
        ranges,
        data: tsvText,
      });
    }
    return copied;
  }

  /**
   * Cut selected ranges to clipboard (copy + delete).
   * Aborts without deleting cells or emitting `cut` if `copy()` fails.
   */
  async cut(ranges: CellRange[]): Promise<boolean> {
    if (ranges.length === 0) return false;

    const copied = await this.copy(ranges);
    if (!copied) return false;

    const seen = new Set<string>();
    const edits: ClipboardCellEdit[] = [];

    for (const rawRange of ranges) {
      const range = this.clampRange(rawRange);
      for (let row = range.startRow; row <= range.endRow; row++) {
        for (let col = range.startCol; col <= range.endCol; col++) {
          const key = `${row}:${col}`;
          if (seen.has(key)) continue;
          seen.add(key);
          edits.push({ row, col, value: null });
        }
      }
    }

    if (this.setBatch && !this.deleteValue) {
      this.setBatch(edits, 'cut');
    } else {
      for (const edit of edits) {
        if (this.deleteValue) {
          this.deleteValue(edit.row, edit.col);
        } else {
          this.setValue(edit.row, edit.col, null);
        }
      }
    }

    if (this.events) {
      this.events.emit('cut', {
        ranges,
        data: '', // Already emitted in copy
      });
    }
    return true;
  }

  /**
   * Paste from clipboard at target location
   * @param targetRow - Target row
   * @param targetCol - Target column
   */
  async paste(targetRow: number, targetCol: number): Promise<void> {
    try {
      // Try to read multiple formats
      const items = await navigator.clipboard.read();

      for (const item of items) {
        // Prefer HTML format (preserves formatting)
        if (item.types.includes('text/html')) {
          const blob = await item.getType('text/html');
          const html = await blob.text();
          const data = this.parseHTML(html);
          this.pasteData(data, targetRow, targetCol);
          return;
        }

        // Fallback to plain text
        if (item.types.includes('text/plain')) {
          const blob = await item.getType('text/plain');
          const text = await blob.text();
          const data = this.parseTSV(text);
          this.pasteData(data, targetRow, targetCol);
          return;
        }
      }
    } catch (error) {
      console.error('Failed to paste from clipboard:', error);

      // Fallback to text API
      try {
        const text = await navigator.clipboard.readText();
        const data = this.parseTSV(text);
        this.pasteData(data, targetRow, targetCol);
      } catch (fallbackError) {
        console.error('Fallback paste also failed:', fallbackError);
      }
    }
  }

  /**
   * Extract a copyable matrix from one or more ranges. All ranges are projected
   * onto their combined bounding box; a cell that falls outside every selected
   * range is emitted empty. A single dense range reduces to that rectangle, so
   * discontiguous multi-selections copy with their relative layout preserved
   * (Excel/Sheets behaviour).
   */
  private extractData(rawRanges: CellRange[]): any[][] {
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
   * Convert data to TSV format
   */
  private toTSV(data: any[][]): string {
    return serializeTSV(data);
  }

  /**
   * Convert data to HTML table format
   */
  private toHTML(data: any[][]): string {
    let html = '<table>';

    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const tag = i === 0 && this.includeHeaders ? 'th' : 'td';

      html += '<tr>';
      for (const cell of row) {
        html += `<${tag}>${this.escapeHTML(String(cell ?? ''))}</${tag}>`;
      }
      html += '</tr>';
    }

    html += '</table>';
    return html;
  }

  /**
   * Escape HTML special characters
   */
  private escapeHTML(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Parse TSV text to 2D array
   */
  private parseTSV(text: string): any[][] {
    return parseTSV(text);
  }

  /**
   * Parse HTML table to 2D array
   */
  private parseHTML(html: string): any[][] {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const table = doc.querySelector('table');

    if (!table) {
      // No table found, treat as plain text
      return this.parseTSV(doc.body.textContent || '');
    }

    const data: any[][] = [];
    const rows = Array.from(table.querySelectorAll('tr'));

    for (const row of rows) {
      const cells = Array.from(row.querySelectorAll('td, th'));
      const rowData: any[] = [];

      for (const cell of cells) {
        rowData.push(cell.textContent || '');
      }

      if (rowData.length > 0) {
        data.push(rowData);
      }
    }

    return data;
  }

  /**
   * Paste data at target location, clamped to grid bounds and batched when supported.
   */
  private pasteData(data: any[][], targetRow: number, targetCol: number): void {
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
        cell: { row: targetRow, col: targetCol },
        data: this.toTSV(data),
      });
    }
  }
}
