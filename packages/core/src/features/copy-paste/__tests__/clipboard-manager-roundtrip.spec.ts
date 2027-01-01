import { ClipboardManager } from '../clipboard-manager';
import { EventEmitter } from '../../../events/event-emitter';
import type { GridEvents } from '../../../events/grid-events';

describe('ClipboardManager cut, TSV roundtrip, bounds & batching', () => {
  afterEach(() => jest.restoreAllMocks());

  function mockClipboard(opts: {
    writeFail?: boolean;
    writeTextFail?: boolean;
    readText?: string;
  }) {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        write: opts.writeFail
          ? jest.fn().mockRejectedValue(new Error('write denied'))
          : jest.fn().mockImplementation(async (items: any[]) => {
              const item = items[0];
              if (item?.data?.['text/plain']) {
                written.push(await item.data['text/plain'].text());
              }
            }),
        writeText: opts.writeTextFail
          ? jest.fn().mockRejectedValue(new Error('writeText denied'))
          : jest.fn().mockImplementation(async (t: string) => {
              written.push(t);
            }),
        read: jest.fn().mockRejectedValue(new Error('no ClipboardItem.read')),
        readText: jest.fn().mockResolvedValue(opts.readText ?? ''),
      },
      configurable: true,
    });
    (globalThis as any).ClipboardItem = class {
      constructor(public data: Record<string, Blob>) {}
    };
    jest.spyOn(console, 'error').mockImplementation(() => {});
    return written;
  }

  it('does NOT delete cells or emit cut event when copy fails', async () => {
    mockClipboard({ writeFail: true, writeTextFail: true });
    const events = new EventEmitter<GridEvents>();
    const cutEvents: unknown[] = [];
    events.on('cut', (e) => cutEvents.push(e));
    const data = [['a', 'b']];
    const mgr = new ClipboardManager({
      events,
      getValue: (r, c) => data[r][c],
      setValue: (r, c, v) => {
        data[r][c] = v;
      },
      getRowCount: () => data.length,
      getColumnCount: () => data[0].length,
    });

    const ok = await mgr.cut([{ startRow: 0, startCol: 0, endRow: 0, endCol: 1 }]);
    expect(ok).toBe(false);
    expect(data).toEqual([['a', 'b']]);
    expect(cutEvents).toHaveLength(0);
  });

  it('losslessly roundtrips TSV containing tabs, newlines, CRLF, and quotes', async () => {
    const written = mockClipboard({ writeFail: true });
    const src = [
      ['hello\tworld', 'line1\nline2'],
      ['has "quotes"', 'plain'],
    ];
    const dst = [
      ['', ''],
      ['', ''],
    ];

    const copyMgr = new ClipboardManager({
      getValue: (r, c) => src[r][c],
      setValue: () => {},
      getRowCount: () => 2,
      getColumnCount: () => 2,
    });
    await copyMgr.copy([{ startRow: 0, startCol: 0, endRow: 1, endCol: 1 }]);
    const tsv = written[0];
    expect(typeof tsv).toBe('string');

    mockClipboard({ readText: tsv });
    const pasteMgr = new ClipboardManager({
      getValue: (r, c) => dst[r][c],
      setValue: (r, c, v) => {
        dst[r][c] = v;
      },
      getRowCount: () => 2,
      getColumnCount: () => 2,
    });
    await pasteMgr.paste(0, 0);
    expect(dst).toEqual(src);
  });

  it('clamps pasted data to grid bounds and sends one batch per gesture', async () => {
    mockClipboard({ readText: 'x\ty\tz\n1\t2\t3\n4\t5\t6' });
    const batches: Array<{ kind: string; edits: Array<{ row: number; col: number; value: any }> }> = [];
    const mgr = new ClipboardManager({
      getValue: () => '',
      setValue: () => {
        throw new Error('should use setBatch');
      },
      setBatch: (edits, kind) => {
        batches.push({ kind, edits: [...edits] });
      },
      getRowCount: () => 2,
      getColumnCount: () => 2,
    });

    await mgr.paste(0, 0);
    expect(batches).toHaveLength(1);
    expect(batches[0].kind).toBe('paste');
    expect(batches[0].edits).toEqual([
      { row: 0, col: 0, value: 'x' },
      { row: 0, col: 1, value: 'y' },
      { row: 1, col: 0, value: '1' },
      { row: 1, col: 1, value: '2' },
    ]);
  });
});
