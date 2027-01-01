export type NullPolicy = 'nulls-equal' | 'nulls-first' | 'nulls-last';
export type DateCompareMode = 'instant' | 'calendar-day';

export interface SemanticComparatorOptions {
  nullPolicy?: NullPolicy;
  treatUndefinedAsNull?: boolean;
  treatEmptyStringAsNull?: boolean;
  treatNaNAsNull?: boolean;
  /** Absolute numeric tolerance (e.g. 1e-9). */
  epsilon?: number;
  /** Relative numeric tolerance (e.g. 1e-6). */
  relativeEpsilon?: number;
  /** 'instant' compares epoch ms; 'calendar-day' compares UTC YYYY-MM-DD. */
  dateMode?: DateCompareMode;
  caseInsensitive?: boolean;
  nfcNormalize?: boolean;
  trimStrings?: boolean;
  locale?: string;
}

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isNullLike(value: unknown, opts: SemanticComparatorOptions = {}): boolean {
  if (value === null) return true;
  if (value === undefined) return opts.treatUndefinedAsNull ?? true;
  if (typeof value === 'number' && Number.isNaN(value)) return opts.treatNaNAsNull ?? true;
  if (typeof value === 'string' && (opts.treatEmptyStringAsNull ?? false)) {
    return (opts.trimStrings ? value.trim() : value) === '';
  }
  return false;
}

export function toCalendarDayKey(value: Date | string): number | null {
  if (typeof value === 'string') {
    const m = ISO_DATE_ONLY_RE.exec(value.trim());
    if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.getUTCFullYear() * 10000 + (parsed.getUTCMonth() + 1) * 100 + parsed.getUTCDate();
  }
  if (Number.isNaN(value.getTime())) return null;
  return value.getUTCFullYear() * 10000 + (value.getUTCMonth() + 1) * 100 + value.getUTCDate();
}

export function normalizeString(value: string, opts: SemanticComparatorOptions): string {
  let s = opts.trimStrings ? value.trim() : value;
  if (opts.nfcNormalize) s = s.normalize('NFC');
  if (opts.caseInsensitive) s = s.toLowerCase();
  return s;
}

export function numbersEqualWithinTolerance(
  a: number,
  b: number,
  opts: SemanticComparatorOptions
): boolean {
  if (Object.is(a, b) || a === b) return true; // Handles -0 === +0
  if (Number.isNaN(a) && Number.isNaN(b)) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const diff = Math.abs(a - b);
  const absEps = opts.epsilon ?? 0;
  const relEps = opts.relativeEpsilon ?? 0;
  if (absEps === 0 && relEps === 0) return false;
  if (diff <= absEps) return true;
  return relEps > 0 && diff <= relEps * Math.max(Math.abs(a), Math.abs(b));
}
