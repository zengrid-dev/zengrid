import type { CellEditor, CellRenderer, HeaderRenderer } from '@zengrid/core';

export function isCellRendererInstance(value: unknown): value is CellRenderer {
  return typeof value === 'object' && value !== null && typeof (value as any).render === 'function';
}

export function isHeaderRendererInstance(value: unknown): value is HeaderRenderer {
  return typeof value === 'object' && value !== null && typeof (value as any).render === 'function';
}

export function isCellEditorInstance(value: unknown): value is CellEditor {
  return typeof value === 'object' && value !== null && typeof (value as any).init === 'function';
}

export function isCellEditorClass(value: unknown): value is new () => CellEditor {
  if (typeof value !== 'function') return false;
  const proto = (value as { prototype?: Record<string, unknown> }).prototype;
  return Boolean(proto && typeof proto['init'] === 'function' && typeof proto['getValue'] === 'function');
}
