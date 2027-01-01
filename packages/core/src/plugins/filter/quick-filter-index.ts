import type { FilterQuickState } from '../../types';

type ReadCell = (row: number, column: number) => unknown;

/** Cache unformatted, effective row text by source index. Never cache view positions. */
export class QuickFilterIndex {
  private text: (string | undefined)[] = [];
  private state: FilterQuickState = { query: '', columns: null };
  private scope = '';
  private search = '';

  get active(): boolean {
    return this.search.length > 0;
  }

  snapshot(): FilterQuickState {
    return { query: this.state.query, columns: this.state.columns?.slice() ?? null };
  }

  set(query = '', columns?: number[]): void {
    const scope = columns?.join(',') ?? '';
    this.search = query.trim().toLowerCase();
    if (scope !== this.scope || !this.search) this.invalidate();
    this.state = { query, columns: columns?.slice() ?? null };
    this.scope = scope;
  }

  invalidate(rows?: readonly number[]): void {
    if (!rows) this.text = [];
    else {
      for (const row of rows) {
        if (this.text[row] !== undefined) this.text[row] = undefined;
      }
    }
  }

  filter(rows: number[], columnCount: number, read: ReadCell): number[] {
    if (!this.active) return rows;
    const columns = this.state.columns?.length
      ? this.state.columns
      : Array.from({ length: columnCount }, (_, i) => i);
    if (!columns.length) return rows;

    // Materialize only rows that passed the upstream pipeline. Loaded sparse
    // pages can use very high absolute source indices and have no rows.raw.
    const { text: cache, search } = this;
    const matches: number[] = [];
    for (const row of rows) {
      let text = cache[row];
      if (text === undefined) {
        let combined = '';
        let separator = '';
        for (const column of columns) {
          const value = read(row, column);
          if (value == null) continue;
          combined += separator + String(value);
          separator = ' ';
        }
        cache[row] = text = combined.toLowerCase();
      }
      if (text.includes(search)) matches.push(row);
    }
    return matches;
  }
}
