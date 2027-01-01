import type { CellRange } from '../../types';
import type { ClipboardCellEdit } from './clipboard-types';
import { ClipboardData } from './clipboard-data';
export type { ClipboardManagerOptions, ClipboardCellEdit } from './clipboard-types';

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
export class ClipboardManager extends ClipboardData {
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
}
