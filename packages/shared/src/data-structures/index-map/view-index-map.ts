import type { ViewIndexMap } from './view-index-map.interface';

/**
 * Default ViewIndexMap storing data indices in visual order.
 * Builds reverse map lazily on first `toVisualIndex()` lookup.
 */
class DefaultViewIndexMap implements ViewIndexMap {
  private readonly _indices: ReadonlyArray<number>;
  private reverseMap: Map<number, number> | null = null;

  constructor(indices: ReadonlyArray<number>) {
    this._indices = indices;
  }

  toDataIndex(visualIndex: number): number {
    if (visualIndex < 0 || visualIndex >= this._indices.length) {
      return -1;
    }
    return this._indices[visualIndex];
  }

  toVisualIndex(dataIndex: number): number {
    if (!this.reverseMap) {
      this.reverseMap = new Map();
      for (let visualIndex = 0; visualIndex < this._indices.length; visualIndex++) {
        this.reverseMap.set(this._indices[visualIndex], visualIndex);
      }
    }
    return this.reverseMap.get(dataIndex) ?? -1;
  }

  get length(): number {
    return this._indices.length;
  }

  get indices(): ReadonlyArray<number> {
    return this._indices;
  }

  *[Symbol.iterator](): IterableIterator<[number, number]> {
    for (let visualIndex = 0; visualIndex < this._indices.length; visualIndex++) {
      yield [visualIndex, this._indices[visualIndex]];
    }
  }
}

/**
 * Allocation-free identity ViewIndexMap where visual index === data index.
 * Used when no sorting or filtering is active.
 */
class IdentityViewIndexMap implements ViewIndexMap {
  private readonly _length: number;

  constructor(rowCount: number) {
    this._length = rowCount;
  }

  toDataIndex(visualIndex: number): number {
    if (visualIndex < 0 || visualIndex >= this._length) {
      return -1;
    }
    return visualIndex;
  }

  toVisualIndex(dataIndex: number): number {
    if (dataIndex < 0 || dataIndex >= this._length) {
      return -1;
    }
    return dataIndex;
  }

  get length(): number {
    return this._length;
  }

  get indices(): ReadonlyArray<number> {
    return Array.from({ length: this._length }, (_, i) => i);
  }

  *[Symbol.iterator](): IterableIterator<[number, number]> {
    for (let i = 0; i < this._length; i++) {
      yield [i, i];
    }
  }
}

/**
 * Create a ViewIndexMap from an array of data indices in visual order.
 */
export function createIndexMap(indices: number[]): ViewIndexMap {
  return new DefaultViewIndexMap(indices);
}

/**
 * Create an allocation-free identity ViewIndexMap where visual === data index.
 */
export function createIdentityIndexMap(rowCount: number): ViewIndexMap {
  if (rowCount < 0) {
    throw new RangeError(`Row count must be non-negative, got ${rowCount}`);
  }
  return new IdentityViewIndexMap(rowCount);
}
