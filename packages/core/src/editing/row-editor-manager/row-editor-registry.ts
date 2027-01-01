import type { CellEditor } from '../cell-editor.interface';
import { TextEditor } from '../text';
import { NumberEditor } from '../number';
import { SelectEditor } from '../select';
import { DateEditor } from '../datetime';
import { CheckboxEditor } from '../checkbox';
import { LargeTextEditor } from '../large-text';

/** The built-in editor types available to row editing by name. */
export function createDefaultEditorRegistry(): Map<string, new () => CellEditor> {
  const editors = new Map<string, new () => CellEditor>();
  editors.set('text', TextEditor);
  editors.set('number', NumberEditor);
  editors.set('select', SelectEditor);
  editors.set('date', DateEditor);
  editors.set('checkbox', CheckboxEditor);
  editors.set('largeText', LargeTextEditor);
  return editors;
}

/** Pick the default editor type for a value when the column names none. */
export function getDefaultEditorType(value: any): string {
  if (typeof value === 'number') return 'number';
  if (value instanceof Date) return 'date';
  return 'text';
}

/**
 * Resolve the editor for a cell: an `editor` instance is reused as-is, an
 * `editor` constructor gets a fresh instance per edit, and a string type name
 * is looked up in the registry (falling back to the text editor).
 */
export function resolveEditor(
  editors: Map<string, new () => CellEditor>,
  column: any,
  currentValue: any
): CellEditor {
  if (
    column?.editor &&
    typeof column.editor === 'object' &&
    typeof column.editor.init === 'function'
  ) {
    return column.editor;
  }
  if (typeof column?.editor === 'function') {
    return new (column.editor as new () => CellEditor)();
  }
  const editorType = (column?.editor as string) || getDefaultEditorType(currentValue);
  const EditorClass = editors.get(editorType);
  if (!EditorClass) {
    console.warn(`Editor type "${editorType}" not found, using text editor`);
    return new TextEditor();
  }
  return new EditorClass();
}
