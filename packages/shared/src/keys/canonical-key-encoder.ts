/**
 * CanonicalKeyEncoder — Collision-free, deterministic, type-tagged key encoding.
 *
 * Replaces JSON.stringify for RowId, composite keys, GROUP BY buckets, and diff maps.
 * Guarantees:
 * - Distinct types never collide (1 vs "1", null vs undefined vs "null", Date vs number)
 * - Length-prefixed strings prevent delimiter injection (["a;b","c"] !== ["a","b;c"])
 * - Object key order does not affect encoding ({a:1,b:2} === {b:2,a:1})
 * - -0 normalizes to +0; NaN, +Infinity, -Infinity, and Invalid Date are preserved
 * - Cycles throw TypeError instead of overflowing the call stack
 */
export function canonicalKey(value: unknown): string {
  const seen = new WeakSet<object>();
  return encode(value, seen);
}

/** Encode a tuple of composite key parts without delimiter collisions. */
export function encodeCompositeKey(parts: readonly unknown[]): string {
  const seen = new WeakSet<object>();
  return encodeArray(parts, seen);
}

function encode(value: unknown, seen: WeakSet<object>): string {
  if (value === undefined) return 'U;';
  if (value === null) return 'N;';

  switch (typeof value) {
    case 'boolean':
      return value ? 'B1;' : 'B0;';
    case 'number':
      if (Number.isNaN(value)) return 'DNaN;';
      if (value === Infinity) return 'D+I;';
      if (value === -Infinity) return 'D-I;';
      if (value === 0) return 'D0;'; // Normalizes -0 to +0
      return `D${value};`;
    case 'bigint':
      return `I${value.toString(10)};`;
    case 'string':
      return `S${value.length}:${value};`;
    case 'symbol':
      throw new TypeError('canonicalKey: symbols cannot be canonically encoded');
    case 'function':
      throw new TypeError('canonicalKey: functions cannot be canonically encoded');
    case 'object':
      return encodeObject(value, seen);
    default:
      throw new TypeError(`canonicalKey: unsupported value type ${typeof value}`);
  }
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function encodeObject(value: object, seen: WeakSet<object>): string {
  if (seen.has(value)) {
    throw new TypeError('canonicalKey: circular reference detected');
  }
  seen.add(value);
  try {
    if (value instanceof Date) {
      const t = value.getTime();
      return Number.isNaN(t) ? 'TNaN;' : `T${t};`;
    }
    if (value instanceof RegExp) {
      return `R${value.source.length}:${value.source};${value.flags};`;
    }
    if (value instanceof Uint8Array) {
      return `Y${value.length}:${bytesToHex(value)};`;
    }
    if (ArrayBuffer.isView(value)) {
      const tag = Object.prototype.toString.call(value);
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      return `V${tag.length}:${tag};${bytes.length}:${bytesToHex(bytes)};`;
    }
    if (value instanceof ArrayBuffer) {
      const bytes = new Uint8Array(value);
      return `F${bytes.length}:${bytesToHex(bytes)};`;
    }
    if (Array.isArray(value)) {
      return encodeArray(value, seen);
    }
    if (value instanceof Map) {
      const encodedEntries: string[] = [];
      value.forEach((v, k) => {
        encodedEntries.push(`${encode(k, seen)}=${encode(v, seen)}`);
      });
      encodedEntries.sort();
      return `M${encodedEntries.length}{${encodedEntries.join('')}}`;
    }
    if (value instanceof Set) {
      const encodedItems: string[] = [];
      value.forEach((item) => encodedItems.push(encode(item, seen)));
      encodedItems.sort();
      return `E${encodedItems.length}{${encodedItems.join('')}}`;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError(
        `canonicalKey: unsupported object type ${Object.prototype.toString.call(value)}`
      );
    }
    const syms = Object.getOwnPropertySymbols(value);
    for (let i = 0; i < syms.length; i++) {
      if (Object.prototype.propertyIsEnumerable.call(value, syms[i])) {
        throw new TypeError(
          'canonicalKey: objects with enumerable symbol keys cannot be canonically encoded'
        );
      }
    }
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    let out = `O${keys.length}{`;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      out += `S${k.length}:${k};${encode(record[k], seen)}`;
    }
    return `${out}}`;
  } finally {
    seen.delete(value);
  }
}

function encodeArray(arr: readonly unknown[], seen: WeakSet<object>): string {
  let out = `A${arr.length}[`;
  for (let i = 0; i < arr.length; i++) {
    out += encode(arr[i], seen);
  }
  return `${out}]`;
}
