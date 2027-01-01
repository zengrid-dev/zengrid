import type { Rectangle, RTreeOptions } from './rtree.interface';

export function validateMaxEntries(maxEntries: number): number {
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 2) {
    throw new RangeError(`RTree maxEntries must be a safe integer >= 2, got ${maxEntries}`);
  }
  return maxEntries;
}

export function validateRTreeOptions(options: RTreeOptions = {}): Required<RTreeOptions> {
  const maxEntries = validateMaxEntries(options.maxEntries ?? 9);
  const maxAllowedMin = Math.floor(maxEntries / 2);
  const defaultMin = Math.max(1, Math.min(maxAllowedMin, Math.ceil(maxEntries * 0.4)));
  const minEntries = options.minEntries ?? defaultMin;

  if (!Number.isSafeInteger(minEntries) || minEntries < 1 || minEntries > maxAllowedMin) {
    throw new RangeError(
      `RTree minEntries must be a safe integer in [1, ${maxAllowedMin}] for maxEntries=${maxEntries}, got ${minEntries}`
    );
  }
  return { maxEntries, minEntries };
}

export function assertFiniteRect(rect: Rectangle, context: string): void {
  if (
    !Number.isFinite(rect.minX) ||
    !Number.isFinite(rect.minY) ||
    !Number.isFinite(rect.maxX) ||
    !Number.isFinite(rect.maxY) ||
    rect.minX > rect.maxX ||
    rect.minY > rect.maxY
  ) {
    throw new RangeError(
      `RTree ${context} requires finite ordered bounds (minX <= maxX, minY <= maxY)`
    );
  }
}

export function assertOrderedRect(rect: Rectangle, context: string): void {
  if (
    typeof rect.minX !== 'number' ||
    typeof rect.minY !== 'number' ||
    typeof rect.maxX !== 'number' ||
    typeof rect.maxY !== 'number' ||
    Number.isNaN(rect.minX) ||
    Number.isNaN(rect.minY) ||
    Number.isNaN(rect.maxX) ||
    Number.isNaN(rect.maxY) ||
    rect.minX > rect.maxX ||
    rect.minY > rect.maxY
  ) {
    throw new RangeError(
      `RTree ${context} requires non-NaN ordered bounds (minX <= maxX, minY <= maxY)`
    );
  }
}

export function assertFinitePoint(x: number, y: number, context: string): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError(`RTree ${context} requires finite coordinates, got (${x}, ${y})`);
  }
}
