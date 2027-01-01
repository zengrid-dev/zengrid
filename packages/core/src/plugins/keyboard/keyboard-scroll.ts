import type { GridStore, GridApi } from '../../reactive/types';
import type { CellRef } from '../../types';
interface Scroller {
  getCellPosition(
    row: number,
    col: number
  ): { x: number; y: number; width: number; height: number };
  getRowAtOffset(offset: number): number;
}

export function keyboardScroll(store: GridStore, api: GridApi) {
  function getScroller(): Scroller | null {
    const fn = api.getMethod('rendering', 'getScroller') as (() => Scroller | null) | undefined;
    return fn ? fn() : null;
  }

  function pageStep(scroller: Scroller | null, scrollContainer: HTMLElement | null): number {
    if (scroller && scrollContainer) {
      const top = scrollContainer.scrollTop;
      const rows =
        scroller.getRowAtOffset(top + scrollContainer.clientHeight) - scroller.getRowAtOffset(top);
      if (rows > 0) return rows;
    }
    return 10;
  }

  function scrollIntoView(cell: CellRef): void {
    const scroller = getScroller();
    const scrollContainer = store.get('dom.scrollContainer') as HTMLElement | null;
    if (!scroller || !scrollContainer) return;

    const pos = scroller.getCellPosition(cell.row, cell.col);
    const st = scrollContainer.scrollTop;
    const sl = scrollContainer.scrollLeft;
    const ch = scrollContainer.clientHeight;
    const cw = scrollContainer.clientWidth;

    let newTop = st;
    let newLeft = sl;
    if (pos.y < st) newTop = pos.y;
    else if (pos.y + pos.height > st + ch) newTop = pos.y + pos.height - ch;
    if (pos.x < sl) newLeft = pos.x;
    else if (pos.x + pos.width > sl + cw) newLeft = pos.x + pos.width - cw;

    if (newTop !== st || newLeft !== sl) {
      scrollContainer.scrollTop = newTop;
      scrollContainer.scrollLeft = newLeft;
      if (store.hasAction('rendering:handleScroll')) {
        store.exec('rendering:handleScroll', newTop, newLeft);
      }
    }
  }

  return { scrollIntoView, pageStep, getScroller };
}
