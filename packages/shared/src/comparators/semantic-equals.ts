import {
  isNullLike,
  normalizeString,
  numbersEqualWithinTolerance,
  toCalendarDayKey,
  type SemanticComparatorOptions,
} from './semantic-helpers';

type SeenPairs = WeakMap<object, WeakSet<object>>;

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function equalsWithSeen(a: unknown, b: unknown, opts: SemanticComparatorOptions, seen: SeenPairs): boolean {
  const aNull = isNullLike(a, opts);
  const bNull = isNullLike(b, opts);
  if (aNull || bNull) return aNull && bNull;

  if (typeof a === 'number' && typeof b === 'number') {
    return numbersEqualWithinTolerance(a, b, opts);
  }
  if (opts.dateMode === 'calendar-day' && (a instanceof Date || b instanceof Date)) {
    const da = a instanceof Date || typeof a === 'string' ? toCalendarDayKey(a) : null;
    const db = b instanceof Date || typeof b === 'string' ? toCalendarDayKey(b) : null;
    if (da !== null && db !== null) return da === db;
  }
  if (a instanceof Date || b instanceof Date) {
    if (!(a instanceof Date && b instanceof Date)) return false;
    const ta = a.getTime();
    const tb = b.getTime();
    return Number.isNaN(ta) && Number.isNaN(tb) ? true : ta === tb;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    return normalizeString(a, opts) === normalizeString(b, opts);
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return a === b;
  }
  if (a === b) return true;

  let peers = seen.get(a);
  if (peers?.has(b)) return true;
  if (!peers) {
    peers = new WeakSet<object>();
    seen.set(a, peers);
  }
  peers.add(b);
  try {
    return compareObjects(a, b, opts, seen);
  } finally {
    peers.delete(b);
  }
}

function compareObjects(a: object, b: object, opts: SemanticComparatorOptions, seen: SeenPairs): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!(Array.isArray(a) && Array.isArray(b)) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!equalsWithSeen(a[i], b[i], opts, seen)) return false;
    }
    return true;
  }
  if (a instanceof Map || b instanceof Map) {
    return a instanceof Map && b instanceof Map && a.size === b.size && mapsEqual(a, b, opts, seen);
  }
  if (a instanceof Set || b instanceof Set) {
    return a instanceof Set && b instanceof Set && a.size === b.size && setsEqual(a, b, opts, seen);
  }
  if (a instanceof RegExp || b instanceof RegExp) {
    return a instanceof RegExp && b instanceof RegExp && a.source === b.source && a.flags === b.flags;
  }
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
    if (!(ArrayBuffer.isView(a) && ArrayBuffer.isView(b))) return false;
    if (Object.prototype.toString.call(a) !== Object.prototype.toString.call(b)) return false;
    return bytesEqual(
      new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
      new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
    );
  }
  if (a instanceof ArrayBuffer || b instanceof ArrayBuffer) {
    return (
      a instanceof ArrayBuffer &&
      b instanceof ArrayBuffer &&
      bytesEqual(new Uint8Array(a), new Uint8Array(b))
    );
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return a === b;

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!equalsWithSeen(recA[k], recB[k], opts, seen)) return false;
  }
  return true;
}

function mapsEqual(
  a: Map<unknown, unknown>,
  b: Map<unknown, unknown>,
  opts: SemanticComparatorOptions,
  seen: SeenPairs
): boolean {
  const bEntries = Array.from(b.entries());
  const used = new Uint8Array(bEntries.length);

  for (const [ka, va] of a.entries()) {
    let matched = -1;
    for (let j = 0; j < bEntries.length; j++) {
      if (used[j] === 0 && Object.is(ka, bEntries[j][0])) {
        if (equalsWithSeen(va, bEntries[j][1], opts, seen)) matched = j;
        break;
      }
    }
    if (matched === -1) {
      for (let j = 0; j < bEntries.length; j++) {
        if (
          used[j] === 0 &&
          equalsWithSeen(ka, bEntries[j][0], opts, seen) &&
          equalsWithSeen(va, bEntries[j][1], opts, seen)
        ) {
          matched = j;
          break;
        }
      }
    }
    if (matched === -1) return false;
    used[matched] = 1;
  }
  return true;
}

function setsEqual(a: Set<unknown>, b: Set<unknown>, opts: SemanticComparatorOptions, seen: SeenPairs): boolean {
  const bItems = Array.from(b.values());
  const used = new Uint8Array(bItems.length);

  for (const xa of a.values()) {
    let matched = -1;
    for (let j = 0; j < bItems.length; j++) {
      if (used[j] === 0 && Object.is(xa, bItems[j])) {
        matched = j;
        break;
      }
    }
    if (matched === -1) {
      for (let j = 0; j < bItems.length; j++) {
        if (used[j] === 0 && equalsWithSeen(xa, bItems[j], opts, seen)) {
          matched = j;
          break;
        }
      }
    }
    if (matched === -1) return false;
    used[matched] = 1;
  }
  return true;
}

export function semanticEquals(a: unknown, b: unknown, opts: SemanticComparatorOptions = {}): boolean {
  return equalsWithSeen(a, b, opts, new WeakMap<object, WeakSet<object>>());
}
