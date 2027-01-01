import type { ColumnDef, FilterAst } from '../../types';
import { FilterAstCompiler } from './filter-ast-compiler';

// Two-row, one-column grid: row 0 = "APAC", row 1 = "apac".
const VALUES = ['APAC', 'apac'];
const getValue = (row: number, _col: number) => VALUES[row];

function containsAst(field: string, value: string): FilterAst {
  return {
    version: 1,
    root: {
      kind: 'group',
      logic: 'AND',
      children: [
        {
          kind: 'predicate',
          target: { field, column: 0 },
          operator: 'contains',
          value,
        },
      ],
    },
  };
}

describe('FilterAstCompiler — column filterParams.caseSensitive', () => {
  it('folds case by default (matches both rows)', () => {
    const columns: ColumnDef[] = [{ field: 'region', header: 'Region', filterable: true }];
    const compiler = new FilterAstCompiler({ colCount: 1, getValue, columns });
    const { predicate } = compiler.compile(containsAst('region', 'apac'));
    expect(predicate).not.toBeNull();
    expect(predicate!(0)).toBe(true); // APAC
    expect(predicate!(1)).toBe(true); // apac
  });

  it('respects exact case when the column sets caseSensitive', () => {
    const columns: ColumnDef[] = [
      { field: 'region', header: 'Region', filterable: true, filterParams: { caseSensitive: true } },
    ];
    const compiler = new FilterAstCompiler({ colCount: 1, getValue, columns });
    const { predicate } = compiler.compile(containsAst('region', 'apac'));
    expect(predicate).not.toBeNull();
    expect(predicate!(0)).toBe(false); // APAC — different case
    expect(predicate!(1)).toBe(true); // apac
  });
});
