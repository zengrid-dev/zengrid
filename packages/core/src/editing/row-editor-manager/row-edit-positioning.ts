import type { RowEditSlot } from './row-editor-types';

/**
 * Position a slot's editor container over its cell. Inline editors are clamped
 * to the cell box; popups size to their own content, anchor to the cell's left
 * edge, and flip above the cell when they would overflow the viewport's bottom.
 */
export function positionSlot(
  slot: RowEditSlot,
  cellElement: HTMLElement,
  container: HTMLElement,
  scrollContainer: HTMLElement | undefined,
  headerHeight: number
): void {
  const cellRect = cellElement.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  let top = cellRect.top - containerRect.top;
  const left = cellRect.left - containerRect.left;

  if (slot.isPopup) {
    slot.container.style.left = `${left}px`;
    slot.container.style.minWidth = `${cellRect.width}px`;
    slot.container.style.width = 'auto';
    slot.container.style.height = 'auto';
    const cellTop = top;
    const cellBottom = cellRect.bottom - containerRect.top;
    let popupTop = slot.popupPosition === 'under' ? cellBottom : cellTop;
    // offsetHeight is 0 until the popup has rendered — skip the flip until then.
    const popupHeight = slot.container.offsetHeight;
    if (scrollContainer && popupHeight > 0) {
      const scrollRect = scrollContainer.getBoundingClientRect();
      if (containerRect.top + popupTop + popupHeight > scrollRect.bottom) {
        popupTop = cellTop - popupHeight;
      }
    }
    if (popupTop < headerHeight) popupTop = headerHeight;
    slot.container.style.top = `${popupTop}px`;
    return;
  }

  if (top < headerHeight) top = headerHeight;
  slot.container.style.top = `${top}px`;
  slot.container.style.left = `${left}px`;
  slot.container.style.width = `${cellRect.width}px`;
  slot.container.style.height = `${cellRect.height}px`;
}

/**
 * Whether the cell is within the visible viewport area. Only completely
 * out-of-view counts (a partially visible cell keeps its editors).
 */
export function isCellInVisibleViewport(
  cellElement: HTMLElement,
  container: HTMLElement,
  scrollContainer: HTMLElement | undefined
): boolean {
  if (!scrollContainer) return true;
  const cellRect = cellElement.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const scrollRect = scrollContainer.getBoundingClientRect();
  const isAbove = cellRect.bottom < containerRect.top;
  const isBelow = cellRect.top > scrollRect.bottom;
  return !isAbove && !isBelow;
}
