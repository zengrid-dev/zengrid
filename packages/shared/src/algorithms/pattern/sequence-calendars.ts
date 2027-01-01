const SHORT_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const LONG_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const LONG_MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export type CaseStyle = 'lower' | 'upper' | 'title';

export interface CyclicMatch {
  kind: 'day' | 'month';
  step: number;
  longForm: boolean;
  caseStyle: CaseStyle;
}

function detectCaseStyle(sample: string): CaseStyle {
  if (sample === sample.toUpperCase()) return 'upper';
  if (sample === sample.toLowerCase()) return 'lower';
  return 'title';
}

function applyCase(word: string, style: CaseStyle): string {
  if (style === 'upper') return word.toUpperCase();
  if (style === 'lower') return word.toLowerCase();
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function detectCyclic(
  strings: string[],
  kind: 'day' | 'month'
): CyclicMatch | null {
  const shortList = kind === 'day' ? SHORT_DAYS : SHORT_MONTHS;
  const longList = kind === 'day' ? LONG_DAYS : LONG_MONTHS;
  const period = shortList.length;

  let longForm: boolean | null = null;
  const indices: number[] = [];

  for (const s of strings) {
    const lower = s.trim().toLowerCase();
    const sIdx = shortList.indexOf(lower);
    const lIdx = longList.indexOf(lower);
    if (sIdx !== -1 && (longForm === null || !longForm)) {
      longForm = false;
      indices.push(sIdx);
    } else if (lIdx !== -1 && (longForm === null || longForm)) {
      longForm = true;
      indices.push(lIdx);
    } else {
      return null;
    }
  }

  const rawDiff = mod(indices[1] - indices[0], period);
  if (rawDiff === 0) return null;
  // Choose shortest signed step (e.g., Wed -> Tue = -1 instead of +6)
  const step = rawDiff > period / 2 ? rawDiff - period : rawDiff;

  for (let i = 2; i < indices.length; i++) {
    if (mod(indices[i] - indices[i - 1], period) !== mod(step, period)) {
      return null;
    }
  }

  return {
    kind,
    step,
    longForm: longForm ?? false,
    caseStyle: detectCaseStyle(strings[0].trim()),
  };
}

export function generateCyclic(
  startValue: string,
  count: number,
  kind: 'day' | 'month',
  step: number,
  longForm: boolean,
  caseStyle: CaseStyle
): string[] {
  const list = kind === 'day' ? (longForm ? LONG_DAYS : SHORT_DAYS) : (longForm ? LONG_MONTHS : SHORT_MONTHS);
  const startIdx = list.indexOf(startValue.trim().toLowerCase());
  if (startIdx === -1) return Array(count).fill(startValue);

  const period = list.length;
  const result: string[] = [];
  for (let i = 0; i < count; i++) {
    result.push(applyCase(list[mod(startIdx + i * step, period)], caseStyle));
  }
  return result;
}

/** Parse Date or ISO YYYY-MM-DD strictly in UTC midnight to avoid DST shifts. */
export function parseUtcDay(value: unknown): { utcMs: number; asIsoString: boolean } | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const utcMs = Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
    return { utcMs, asIsoString: false };
  }
  if (typeof value === 'string') {
    const m = ISO_DATE_RE.exec(value.trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    return { utcMs: dt.getTime(), asIsoString: true };
  }
  return null;
}

export function formatUtcIsoDate(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function detectDateStepDays(values: unknown[]): { stepDays: number; asIsoString: boolean } | null {
  const parsed = values.map(parseUtcDay);
  if (parsed.some((p) => p === null)) return null;
  const stepDays = (parsed[1]!.utcMs - parsed[0]!.utcMs) / MS_PER_DAY;
  if (!Number.isInteger(stepDays)) return null;
  for (let i = 2; i < parsed.length; i++) {
    if ((parsed[i]!.utcMs - parsed[i - 1]!.utcMs) / MS_PER_DAY !== stepDays) return null;
  }
  return { stepDays, asIsoString: parsed[0]!.asIsoString };
}

export function generateDateSequence(startValue: unknown, count: number, stepDays: number, asIsoString: boolean): unknown[] {
  const parsed = parseUtcDay(startValue);
  if (!parsed) return Array(count).fill(startValue);
  const out: unknown[] = [];
  for (let i = 0; i < count; i++) {
    const ms = parsed.utcMs + i * stepDays * MS_PER_DAY;
    out.push(asIsoString ? formatUtcIsoDate(ms) : new Date(ms));
  }
  return out;
}
