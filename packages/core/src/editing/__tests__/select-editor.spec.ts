/**
 * @jest-environment jsdom
 */

import { SelectEditor, type SelectEditorOptions } from '../select';
import type { EditorParams } from '../cell-editor.interface';

describe('SelectEditor', () => {
  let container: HTMLElement;

  const paramsWith = (options: SelectEditorOptions): EditorParams => ({
    cell: { row: 0, col: 1 },
    column: { field: 'status', header: 'Status' },
    onComplete: jest.fn(),
    onChange: jest.fn(),
    options,
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('renders the provided options and selects the current value', () => {
    const editor = new SelectEditor();
    editor.init(container, 'inactive', paramsWith({ options: ['active', 'inactive', 'pending'] }));
    const select = container.querySelector('select') as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.options.length).toBe(3);
    expect(select.value).toBe('inactive');
  });

  it('maps { value, label } options and returns the original value type', () => {
    const editor = new SelectEditor();
    editor.init(container, 2, paramsWith({ options: [
      { value: 1, label: 'One' },
      { value: 2, label: 'Two' },
    ] }));
    expect(editor.getValue()).toBe(2);
  });

  it('is valid with no validator', () => {
    const editor = new SelectEditor();
    editor.init(container, 'active', paramsWith({ options: ['active', 'inactive'] }));
    expect(editor.isValid()).toBe(true);
  });

  it('rejects an empty selection via a validator, with the returned message', () => {
    const editor = new SelectEditor();
    editor.init(container, null, paramsWith({
      options: ['active', 'inactive'],
      allowEmpty: true,
      validator: (v) => (v ? true : 'Please choose a status'),
    }));
    const result = editor.isValid();
    expect(result).toEqual({ valid: false, message: 'Please choose a status' });
  });

  it('passes the validator once a value is chosen', () => {
    const editor = new SelectEditor();
    editor.init(container, null, paramsWith({
      options: ['active', 'inactive'],
      allowEmpty: true,
      validator: (v) => (v ? true : 'required'),
    }));
    const select = container.querySelector('select') as HTMLSelectElement;
    select.value = 'active';
    expect(editor.isValid()).toBe(true);
  });
});
