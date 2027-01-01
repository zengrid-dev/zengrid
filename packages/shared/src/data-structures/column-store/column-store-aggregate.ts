import type { BitSet } from '../../collections/bitset';
import type { AggregateOperation, AggregationResult } from './column-store.interface';

// Hoist intrinsics out of the hot loop: inside Node vm.Context (e.g. Jest),
// per-iteration global Math/Number property lookups add ~100x overhead.
const abs = Math.abs;
const isFiniteNumber = Number.isFinite;

/**
 * Vectorized numeric column aggregation with optional BitSet null mask.
 * Uses Neumaier compensated summation to prevent float64 catastrophic cancellation.
 */
export function aggregateNumericColumn(
  column: Int32Array | Float64Array,
  nullMask: BitSet | undefined,
  rows: number,
  columnName: string,
  operation: AggregateOperation
): AggregationResult {
  const hasNulls = nullMask !== undefined && nullMask.hasAny();
  let value = 0;
  let count = 0;

  switch (operation) {
    case 'sum':
    case 'avg': {
      let sum = 0;
      let comp = 0; // Neumaier compensation term
      if (!hasNulls) {
        count = rows;
        for (let i = 0; i < rows; i++) {
          const x = column[i];
          const t = sum + x;
          if (isFiniteNumber(t)) {
            comp += abs(sum) >= abs(x) ? sum - t + x : x - t + sum;
            sum = t;
          } else {
            sum = t;
            comp = 0;
          }
        }
      } else {
        for (let i = 0; i < rows; i++) {
          if (!nullMask.get(i)) {
            const x = column[i];
            const t = sum + x;
            if (isFiniteNumber(t)) {
              comp += abs(sum) >= abs(x) ? sum - t + x : x - t + sum;
              sum = t;
            } else {
              sum = t;
              comp = 0;
            }
            count++;
          }
        }
      }
      const total = sum + comp;
      value = operation === 'avg' ? (count > 0 ? total / count : 0) : total;
      break;
    }

    case 'min': {
      let min = Infinity;
      if (!hasNulls) {
        count = rows;
        for (let i = 0; i < rows; i++) {
          const x = column[i];
          if (x < min) min = x;
        }
      } else {
        for (let i = 0; i < rows; i++) {
          if (!nullMask.get(i)) {
            const x = column[i];
            if (x < min) min = x;
            count++;
          }
        }
      }
      value = count === 0 ? 0 : min;
      break;
    }

    case 'max': {
      let max = -Infinity;
      if (!hasNulls) {
        count = rows;
        for (let i = 0; i < rows; i++) {
          const x = column[i];
          if (x > max) max = x;
        }
      } else {
        for (let i = 0; i < rows; i++) {
          if (!nullMask.get(i)) {
            const x = column[i];
            if (x > max) max = x;
            count++;
          }
        }
      }
      value = count === 0 ? 0 : max;
      break;
    }

    case 'count':
      count = hasNulls ? rows - nullMask.popCount() : rows;
      value = count;
      break;

    default:
      throw new Error(`Unknown aggregation operation: ${operation}`);
  }

  return { operation, column: columnName, value, count };
}
