/**
 * @jest-environment jsdom
 */

import {
  LargeTextEditor,
  createLargeTextEditor,
  type LargeTextEditorOptions,
} from '../large-text';
import type { EditorParams } from '../cell-editor.interface';

describe('LargeTextEditor', () => {
  let container: HTMLElement;
  let params: EditorParams;

  beforeEach(() => {
    container = document.createElement('div');
    params = {
      cell: { row: 2, col: 3 },
      column: { field: 'notes', header: 'Notes' },
      rowData: { id: 1, notes: 'hello' },
      onComplete: jest.fn(),
      onChange: jest.fn(),
    } as EditorParams;
  });

  it('renders a multi-line textarea with the initial value', () => {
    const editor = new LargeTextEditor();
    editor.init(container, 'line one\nline two', params);

    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect(textarea?.value).toBe('line one\nline two');
    expect(textarea?.getAttribute('aria-multiline')).toBe('true');
  });

  it('returns the current multi-line value verbatim (newlines preserved)', () => {
    const editor = new LargeTextEditor();
    editor.init(container, 'a', params);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'first\nsecond\nthird';
    expect(editor.getValue()).toBe('first\nsecond\nthird');
  });

  it('applies declarative editorOptions from params.options over constructor defaults', () => {
    const editor = new LargeTextEditor({ rows: 3 });
    params.options = {
      rows: 8,
      placeholder: 'Add a note…',
      maxLength: 120,
      required: true,
    } as LargeTextEditorOptions;
    editor.init(container, '', params);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.rows).toBe(8);
    expect(textarea.placeholder).toBe('Add a note…');
    expect(textarea.maxLength).toBe(120);
    expect(textarea.required).toBe(true);
  });

  it('renders a live character counter when showCharCount is set', () => {
    const editor = new LargeTextEditor({ showCharCount: true, maxLength: 50 });
    editor.init(container, 'hello', params);

    const counter = container.querySelector('.zg-large-text-editor-counter');
    expect(counter?.textContent).toBe('5 / 50');

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'hello world';
    textarea.dispatchEvent(new Event('input'));
    expect(counter?.textContent).toBe('11 / 50');
  });

  it('Enter inserts a newline (does not commit); Ctrl+Enter commits', () => {
    const editor = new LargeTextEditor();
    editor.init(container, 'x', params);
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;

    const plainEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(plainEnter);
    // Plain Enter must not be prevented (native newline) and must not commit.
    expect(plainEnter.defaultPrevented).toBe(false);
    expect(params.onComplete).not.toHaveBeenCalled();

    const ctrlEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    textarea.dispatchEvent(ctrlEnter);
    expect(ctrlEnter.defaultPrevented).toBe(true);
    expect(params.onComplete).toHaveBeenCalledWith('x', false);
  });

  it('validates required + custom validator', () => {
    const editor = new LargeTextEditor({
      required: true,
      validator: (v: string) => v.length >= 3 || 'too short',
    });
    editor.init(container, '', params);
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;

    textarea.value = '';
    expect(editor.isValid()).toEqual({ valid: false, message: 'This field is required' });

    textarea.value = 'ab';
    expect(editor.isValid()).toEqual({ valid: false, message: 'too short' });

    textarea.value = 'abc';
    expect(editor.isValid()).toBe(true);
  });

  it('createLargeTextEditor returns an instance', () => {
    expect(createLargeTextEditor({ rows: 4 })).toBeInstanceOf(LargeTextEditor);
  });

  it('cleans up the panel on destroy', () => {
    const editor = new LargeTextEditor();
    editor.init(container, 'x', params);
    expect(container.querySelector('textarea')).not.toBeNull();
    editor.destroy();
    expect(container.querySelector('textarea')).toBeNull();
  });
});
