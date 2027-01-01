import type { RowEditSlot } from './row-editor-types';

/**
 * Flag a slot's editor as invalid without blocking the UI: red border, tooltip,
 * and a visible inline message below the field. The row stays open so the user
 * can fix the value or press Escape.
 */
export function markSlotInvalid(slot: RowEditSlot, message: string): void {
  const field = slot.container.querySelector('input, select, textarea') as HTMLElement | null;
  if (field) {
    field.style.borderColor = '#d32f2f';
    field.title = message;
  }
  let hint = slot.container.querySelector('.zg-editor-error') as HTMLElement | null;
  if (!hint) {
    hint = document.createElement('div');
    hint.className = 'zg-editor-error';
    slot.container.appendChild(hint);
  }
  hint.textContent = message;
}
