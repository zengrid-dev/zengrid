import type { RowEditorContext } from './row-editor-types';
import { commitCurrentRow } from './row-edit-lifecycle';

/**
 * A click outside every editor (and outside registered popups like calendars)
 * commits the row — unless `stopEditingWhenCellsLoseFocus` is false, in which
 * case only Enter/Escape or the API close it.
 */
export function handleClickOutside(ctx: RowEditorContext, event: MouseEvent): void {
  const target = event.target as HTMLElement;
  for (const slot of ctx.state.slots) {
    if (slot.container.contains(target)) return;
  }
  for (const popup of ctx.editorPopups) {
    if (popup.contains(target)) return;
  }
  if (
    target.closest('.vanilla-calendar-wrapper') ||
    target.closest('.date-range-calendar-wrapper') ||
    target.closest('.vanilla-calendar')
  ) {
    return;
  }
  if (!ctx.stopEditingWhenCellsLoseFocus) return;
  commitCurrentRow(ctx);
}
