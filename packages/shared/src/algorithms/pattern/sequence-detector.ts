import {
  detectCyclic,
  generateCyclic,
  detectDateStepDays,
  generateDateSequence,
  type CaseStyle,
} from './sequence-calendars';

export type SequenceType =
  | 'arithmetic'
  | 'geometric'
  | 'date'
  | 'day'
  | 'month'
  | 'text'
  | 'constant'
  | 'none';

export interface SequencePattern {
  type: SequenceType;
  step?: number;
  ratio?: number;
  template?: string;
  padWidth?: number;
  longForm?: boolean;
  caseStyle?: CaseStyle;
  asIsoString?: boolean;
  confidence: number;
}

function isStrictNumeric(v: unknown): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '') return false;
    return Number.isFinite(Number(trimmed));
  }
  return false;
}

function matchPattern(values: any[]): SequencePattern | null {
  if (values.every((v) => v === values[0])) {
    return { type: 'constant', confidence: 1.0 };
  }
  const dateMatch = detectDateStepDays(values);
  if (dateMatch && dateMatch.stepDays !== 0) {
    return { type: 'date', step: dateMatch.stepDays, asIsoString: dateMatch.asIsoString, confidence: 1.0 };
  }
  if (values.every(isStrictNumeric)) {
    const numbers = values.map((v) => Number(v));
    const arithmetic = detectArithmetic(numbers);
    if (arithmetic.confidence > 0.8) return arithmetic;
    const geometric = detectGeometric(numbers);
    if (geometric.confidence > 0.8) return geometric;
  }
  if (values.every((v) => typeof v === 'string')) {
    const strings = values as string[];
    const dayMatch = detectCyclic(strings, 'day');
    if (dayMatch) return { type: 'day', ...dayMatch, confidence: 1.0 };
    const monthMatch = detectCyclic(strings, 'month');
    if (monthMatch) return { type: 'month', ...monthMatch, confidence: 1.0 };
    const textPattern = detectTextPattern(strings);
    if (textPattern.confidence > 0.7) return textPattern;
  }
  return null;
}

export function detectSequence(values: any[]): SequencePattern {
  if (values.length < 2) return { type: 'none', confidence: 0 };
  return matchPattern(values) ?? { type: 'none', confidence: 0 };
}

function detectArithmetic(numbers: number[]): SequencePattern {
  const diffs: number[] = [];
  for (let i = 1; i < numbers.length; i++) diffs.push(numbers[i] - numbers[i - 1]);
  const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  const variance = diffs.reduce((s, d) => s + (d - avg) * (d - avg), 0) / diffs.length;
  return variance < 0.01 ? { type: 'arithmetic', step: avg, confidence: 1.0 } : { type: 'none', confidence: 0 };
}

function detectGeometric(numbers: number[]): SequencePattern {
  if (numbers.some((n) => n === 0)) return { type: 'none', confidence: 0 };
  const ratios: number[] = [];
  for (let i = 1; i < numbers.length; i++) ratios.push(numbers[i] / numbers[i - 1]);
  const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  const variance = ratios.reduce((s, r) => s + (r - avg) * (r - avg), 0) / ratios.length;
  return variance < 0.01 ? { type: 'geometric', ratio: avg, confidence: 1.0 } : { type: 'none', confidence: 0 };
}

function detectTextPattern(strings: string[]): SequencePattern {
  const parts = strings.map((s) => {
    const match = s.match(/^(.*?)(\d+)$/);
    return match ? { prefix: match[1], rawNum: match[2], num: parseInt(match[2], 10) } : null;
  });
  if (parts.some((p) => p === null)) return { type: 'none', confidence: 0 };

  const prefix = parts[0]!.prefix;
  if (!parts.every((p) => p!.prefix === prefix)) return { type: 'none', confidence: 0 };

  const arith = detectArithmetic(parts.map((p) => p!.num));
  if (arith.type !== 'arithmetic') return { type: 'none', confidence: 0 };

  const hasLeadingZero = parts.some((p) => p!.rawNum.length > 1 && p!.rawNum.startsWith('0'));
  const padWidth = hasLeadingZero ? parts[0]!.rawNum.length : 0;

  return {
    type: 'text',
    template: `${prefix}{n}`,
    step: arith.step,
    padWidth,
    confidence: 0.9,
  };
}

export function generateSequence(pattern: SequencePattern, startValue: any, count: number): any[] {
  if (count <= 0) return [];
  switch (pattern.type) {
    case 'arithmetic': {
      const out: number[] = [];
      let current = Number(startValue);
      for (let i = 0; i < count; i++) {
        out.push(current);
        current += pattern.step ?? 0;
      }
      return out;
    }
    case 'geometric': {
      const out: number[] = [];
      let current = Number(startValue);
      for (let i = 0; i < count; i++) {
        out.push(current);
        current *= pattern.ratio ?? 1;
      }
      return out;
    }
    case 'day':
    case 'month':
      return generateCyclic(
        String(startValue),
        count,
        pattern.type,
        pattern.step ?? 1,
        pattern.longForm ?? false,
        pattern.caseStyle ?? 'title'
      );
    case 'date':
      return generateDateSequence(startValue, count, pattern.step ?? 1, pattern.asIsoString ?? true);
    case 'text': {
      const match = String(startValue).match(/^(.*?)(\d+)$/);
      if (!match) return Array(count).fill(startValue);
      const prefix = match[1];
      let num = parseInt(match[2], 10);
      const pad = pattern.padWidth ?? 0;
      const out: string[] = [];
      for (let i = 0; i < count; i++) {
        const formatted = pad > 0 ? String(num).padStart(pad, '0') : String(num);
        out.push(prefix + formatted);
        num += pattern.step ?? 1;
      }
      return out;
    }
    default:
      return Array(count).fill(startValue);
  }
}

export function autofill(source: any[], targetLength: number): any[] {
  if (source.length === 0) return [];
  if (targetLength <= source.length) return source.slice(0, targetLength);

  const pattern = detectSequence(source);
  if (pattern.type === 'none' || pattern.confidence < 0.5) {
    const result = [...source];
    while (result.length < targetLength) {
      result.push(source[result.length % source.length]);
    }
    return result.slice(0, targetLength);
  }

  const remaining = targetLength - source.length;
  const lastValue = source[source.length - 1];
  const generated = generateSequence(pattern, lastValue, remaining + 1).slice(1);
  return [...source, ...generated];
}
