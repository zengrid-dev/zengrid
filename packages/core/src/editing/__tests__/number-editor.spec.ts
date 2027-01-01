/**
 * @jest-environment jsdom
 */

import { NumberEditor, type NumberEditorOptions } from '../number';
import type { EditorParams } from '../cell-editor.interface';

describe('NumberEditor', () => {
  let container: HTMLElement;

  const paramsWith = (options?: NumberEditorOptions): EditorParams =>
    ({
      cell: { row: 0, col: 0 },
      column: { field: 'mrr', header: 'MRR' },
      options,
    } as EditorParams);

  const setValue = (v: string) => {
    const input = container.querySelector('input')!;
    input.value = v;
  };

  beforeEach(() => {
    container = document.createElement('div');
  });

  it('reads declarative options from params.options (min/max/step)', () => {
    const editor = new NumberEditor();
    editor.init(container, 5, paramsWith({ min: 0, max: 100, step: 5 }));
    const input = container.querySelector('input')!;
    expect(input.type).toBe('number');
    expect(input.min).toBe('0');
    expect(input.max).toBe('100');
    expect(input.step).toBe('5');
  });

  it('rejects values outside min/max via isValid', () => {
    const editor = new NumberEditor();
    editor.init(container, 0, paramsWith({ min: 10, max: 20 }));
    setValue('5');
    expect(editor.isValid()).toMatchObject({ valid: false });
    setValue('15');
    expect(editor.isValid()).toBe(true);
  });

  it('runs a custom validator after the built-in checks pass', () => {
    const editor = new NumberEditor();
    editor.init(
      container,
      0,
      paramsWith({ validator: (v) => (v % 2 === 0 ? true : 'Must be even') })
    );
    setValue('3');
    expect(editor.isValid()).toEqual({ valid: false, message: 'Must be even' });
    setValue('4');
    expect(editor.isValid()).toBe(true);
  });

  it('validator returning false yields a generic message', () => {
    const editor = new NumberEditor();
    editor.init(container, 0, paramsWith({ validator: () => false }));
    setValue('42');
    expect(editor.isValid()).toEqual({ valid: false, message: 'Invalid value' });
  });

  it('built-in min/max reject before the custom validator runs', () => {
    const validator = jest.fn(() => true);
    const editor = new NumberEditor();
    editor.init(container, 0, paramsWith({ min: 10, validator }));
    setValue('3');
    expect(editor.isValid()).toMatchObject({ valid: false });
    expect(validator).not.toHaveBeenCalled();
  });
});
