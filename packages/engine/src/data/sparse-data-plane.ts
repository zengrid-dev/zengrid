import { PagedChunkStore, type PagedChunkStoreStats } from '@zengrid/shared';
import { cloneValue, encodeRowKey, isForbiddenKey, type DataRow, type RowId, type RowVersion } from '../types';

export interface StoredRow<TRow extends DataRow = DataRow> {
  readonly id: RowId;
  readonly key: string;
  readonly index: number;
  readonly data: TRow;
  version?: RowVersion;
}

export interface SparseDataPlaneOptions<TRow extends DataRow = DataRow> {
  pageSize?: number;
  maxPages?: number;
  rowCount?: number;
  getRowId?: (row: TRow, rowIndex: number) => RowId;
  getRowVersion?: (row: TRow) => RowVersion | undefined;
  onEvictPage?: (pageIndex: number, rows: readonly StoredRow<TRow>[]) => void;
  onRowCountChange?: (rowCount: number) => void;
  isRowDirty?: (rowKey: string) => boolean;
}

export interface SparseDataPlaneStats extends PagedChunkStoreStats {
  logicalRowCount: number;
  indexedRows: number;
  trackedVersions: number;
}

function defaultGetRowId<TRow extends DataRow>(row: TRow, idx: number): RowId {
  const c = row.id;
  if (typeof c === 'string' || typeof c === 'number' || typeof c === 'bigint') return c;
  if (Array.isArray(c) && c.length > 0) return c as RowId;
  return idx;
}

/** RowId-indexed paged chunk storage backed by PagedChunkStore (zero dense row arrays). */
export class SparseDataPlane<TRow extends DataRow = DataRow> {
  readonly pageSize: number;
  readonly maxPages: number;
  private readonly store: PagedChunkStore<StoredRow<TRow>>;
  private readonly rowKeyToIndex = new Map<string, number>();
  private readonly versions = new Map<string, RowVersion>();
  private readonly getRowIdFn: (row: TRow, rowIndex: number) => RowId;
  private readonly getRowVersionFn?: (row: TRow) => RowVersion | undefined;
  private readonly isRowDirtyFn?: (rowKey: string) => boolean;
  private onRowCountChangeFn?: (rowCount: number) => void;
  private logicalRowCount: number;

  constructor(options: SparseDataPlaneOptions<TRow> = {}) {
    this.pageSize = options.pageSize ?? 256;
    this.maxPages = options.maxPages ?? 64;
    this.logicalRowCount = options.rowCount ?? 0;
    this.getRowIdFn = options.getRowId ?? defaultGetRowId;
    this.getRowVersionFn = options.getRowVersion;
    this.isRowDirtyFn = options.isRowDirty;
    this.onRowCountChangeFn = options.onRowCountChange;
    this.store = new PagedChunkStore<StoredRow<TRow>>({
      pageSize: this.pageSize,
      maxPages: this.maxPages,
      onEvictPage: (pageIndex, page) => {
        const evicted: StoredRow<TRow>[] = [];
        for (let i = 0; i < page.length; i++) {
          const entry = page[i];
          if (!entry) continue;
          this.dropIndex(entry.key, entry.index);
          evicted.push(entry);
        }
        options.onEvictPage?.(pageIndex, evicted);
      },
    });
  }

  private dropIndex(key: string, expectedIdx: number): void {
    if (this.rowKeyToIndex.get(key) !== expectedIdx) return;
    this.rowKeyToIndex.delete(key);
    if (!this.isRowDirtyFn?.(key)) this.versions.delete(key);
  }

  get rowCount(): number { return this.logicalRowCount; }
  setRowCountListener(listener: ((rowCount: number) => void) | undefined): void { this.onRowCountChangeFn = listener; }

  setRowCount(count: number): void {
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError(`SparseDataPlane rowCount must be a non-negative integer, got ${count}`);
    }
    if (count < this.logicalRowCount) {
      for (const [key, idx] of Array.from(this.rowKeyToIndex.entries())) {
        if (idx < count) continue;
        this.store.delete(idx);
        this.dropIndex(key, idx);
      }
    }
    if (this.logicalRowCount === count) return;
    this.logicalRowCount = count;
    this.onRowCountChangeFn?.(count);
  }

  setRow(rowIndex: number, data: TRow, explicitId?: RowId, version?: RowVersion): StoredRow<TRow> {
    const id = explicitId ?? this.getRowIdFn(data, rowIndex);
    const key = encodeRowKey(id);
    const prev = this.store.get(rowIndex);
    if (prev && prev.key !== key) this.dropIndex(prev.key, rowIndex);
    const existingIndex = this.rowKeyToIndex.get(key);
    if (existingIndex !== undefined && existingIndex !== rowIndex) this.store.delete(existingIndex);
    const resolvedVersion = version ?? this.getRowVersionFn?.(data) ?? this.versions.get(key);
    const record: StoredRow<TRow> = {
      id, key, index: rowIndex, data: cloneValue(data),
      ...(resolvedVersion !== undefined ? { version: resolvedVersion } : {}),
    };
    this.store.set(rowIndex, record);
    this.rowKeyToIndex.set(key, rowIndex);
    if (resolvedVersion !== undefined) this.versions.set(key, resolvedVersion);
    if (rowIndex + 1 > this.logicalRowCount) {
      this.logicalRowCount = rowIndex + 1;
      this.onRowCountChangeFn?.(this.logicalRowCount);
    }
    return record;
  }

  setPage(pageIndex: number, rows: readonly TRow[], offset = 0): void {
    if (!Number.isInteger(pageIndex) || pageIndex < 0) {
      throw new RangeError(`SparseDataPlane pageIndex must be non-negative, got ${pageIndex}`);
    }
    const base = pageIndex * this.pageSize + offset;
    for (let i = 0; i < rows.length; i++) this.setRow(base + i, rows[i]);
  }

  discardPage(pageIndex: number): void {
    const page = this.store.getPage(pageIndex);
    if (!page) return;
    if (this.store.isPinned(pageIndex)) this.store.unpinPage(pageIndex);
    for (let i = 0; i < page.length; i++) {
      const entry = page[i];
      if (!entry) continue;
      this.dropIndex(entry.key, entry.index);
      this.store.delete(entry.index);
    }
  }

  reloadPage(pageIndex: number, rows: readonly TRow[]): void {
    const wasPinned = this.store.isPinned(pageIndex);
    this.discardPage(pageIndex);
    if (wasPinned) this.store.pinPage(pageIndex);
    this.setPage(pageIndex, rows);
  }

  hasRow(rowId: RowId): boolean { return this.rowKeyToIndex.has(encodeRowKey(rowId)); }
  getRowIndex(rowId: RowId): number | undefined { return this.rowKeyToIndex.get(encodeRowKey(rowId)); }
  getRecord(rowId: RowId): StoredRow<TRow> | undefined { return this.getRecordByKey(encodeRowKey(rowId)); }
  getRecordByKey(rowKey: string): StoredRow<TRow> | undefined {
    const idx = this.rowKeyToIndex.get(rowKey);
    return idx === undefined ? undefined : this.store.get(idx);
  }
  getRow(rowId: RowId): TRow | undefined { return this.getRecord(rowId)?.data; }
  getRowAt(rowIndex: number): TRow | undefined { return this.store.get(rowIndex)?.data; }
  getValue(rowId: RowId, field: string): unknown {
    return isForbiddenKey(field) ? undefined : this.getRecord(rowId)?.data[field];
  }

  applyCellValue(rowKey: string, field: string, value: unknown, nextVersion?: RowVersion): boolean {
    if (isForbiddenKey(field)) return false;
    const record = this.getRecordByKey(rowKey);
    if (!record) return false;
    (record.data as Record<string, unknown>)[field] = cloneValue(value);
    if (nextVersion !== undefined) { record.version = nextVersion; this.versions.set(rowKey, nextVersion); }
    return true;
  }

  getVersion(rowId: RowId): RowVersion | undefined { return this.getVersionByKey(encodeRowKey(rowId)); }
  getVersionByKey(rowKey: string): RowVersion | undefined {
    return this.versions.get(rowKey) ?? this.getRecordByKey(rowKey)?.version;
  }
  setVersion(rowId: RowId, version: RowVersion): void {
    const key = encodeRowKey(rowId);
    this.versions.set(key, version);
    const record = this.getRecordByKey(key);
    if (record) record.version = version;
  }

  getRange(start: number, end: number): Array<StoredRow<TRow> | undefined> { return this.store.getRange(start, end); }
  pinPage(pageIndex: number): void { this.store.pinPage(pageIndex); }
  unpinPage(pageIndex: number): void { this.store.unpinPage(pageIndex); }
  pinRow(rowId: RowId): boolean {
    const idx = this.rowKeyToIndex.get(encodeRowKey(rowId));
    if (idx === undefined) return false;
    this.store.pinPage(Math.floor(idx / this.pageSize));
    return true;
  }

  /** Iterate resident indices only, independently of the logical table size. */
  loadedIndices(): IterableIterator<number> { return this.rowKeyToIndex.values(); }

  clear(): void { this.store.clear(); this.rowKeyToIndex.clear(); this.versions.clear(); }

  getStats(): SparseDataPlaneStats {
    return { ...this.store.getStats(), logicalRowCount: this.logicalRowCount,
      indexedRows: this.rowKeyToIndex.size, trackedVersions: this.versions.size };
  }
}
