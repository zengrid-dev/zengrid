import { CSVExporter } from './csv-exporter';

describe('CSVExporter formula neutralization', () => {
  it('neutralizes formula-triggering string cells by default', () => {
    const rows = [
      ['=SUM(A1:A2)', '+1+1', '-1+1', '@SUM(1,2)', '\tcmd', '\rcmd', 'plain', -42, 3.14],
    ];
    const exporter = new CSVExporter({
      rowCount: rows.length,
      colCount: rows[0].length,
      getValue: (r, c) => rows[r][c],
    });

    const csv = exporter.export();
    expect(csv).toBe(
      `'=SUM(A1:A2),'+1+1,'-1+1,"'@SUM(1,2)",'\tcmd,"'\rcmd",plain,-42,3.14`
    );
  });

  it('neutralizes formula-triggering headers by default', () => {
    const exporter = new CSVExporter({
      rowCount: 0,
      colCount: 2,
      getValue: () => '',
      getColumnHeader: (c) => (c === 0 ? '=Header' : 'Name'),
    });

    expect(exporter.export({ includeHeaders: true })).toBe("'=Header,Name");
  });

  it('allows explicit opt-out via neutralizeFormulas: false', () => {
    const rows = [['=SUM(A1:A2)', '-42', -42]];
    const exporter = new CSVExporter({
      rowCount: 1,
      colCount: 3,
      getValue: (r, c) => rows[r][c],
    });

    expect(exporter.export({ neutralizeFormulas: false })).toBe('=SUM(A1:A2),-42,-42');
  });

  it('preserves numeric values including negative numbers, zero, and floats', () => {
    const rows = [[0, -0, -1, -123.45, 99]];
    const exporter = new CSVExporter({
      rowCount: 1,
      colCount: 5,
      getValue: (r, c) => rows[r][c],
    });

    expect(exporter.export()).toBe('0,0,-1,-123.45,99');
  });

  it('satisfies round-trip invariant across seeded strings and numbers', () => {
    let seed = 1337;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const prefixes = ['=', '+', '-', '@', '\t', '\r', 'a', '1'];

    for (let i = 0; i < 200; i++) {
      const value = i % 3 === 0 ? -Math.floor(next() * 1000) : `${prefixes[i % prefixes.length]}val${i}`;
      const exporter = new CSVExporter({
        rowCount: 1,
        colCount: 1,
        getValue: () => value,
      });
      const out = exporter.export();
      if (typeof value === 'number') {
        expect(out).toBe(String(value));
      } else if (['=', '+', '-', '@', '\t', '\r'].includes(value[0])) {
        const unquoted = out.startsWith('"') && out.endsWith('"') ? out.slice(1, -1) : out;
        expect(unquoted.startsWith("'")).toBe(true);
      } else {
        expect(out).toBe(value);
      }
    }
  });
});
