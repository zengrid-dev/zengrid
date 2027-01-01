import type { GridApi } from '../../reactive/types';
import type { GridOptions } from '../../types';
import { layoutViewportTop } from '../dom/viewport-insets';

const BAR_HEIGHT = 56;

function createHost(viewport: HTMLElement, side: 'top' | 'bottom'): HTMLElement {
  const host = document.createElement('div');
  host.className = 'zg-pagination-host zg-pagination-host--' + side;
  host.style.cssText = 'position:absolute;left:0;right:0;z-index:9;overflow:hidden;';
  host.style.height = BAR_HEIGHT + 'px';
  if (side === 'bottom') host.style.bottom = '0';
  viewport.appendChild(host);
  return host;
}

function sizeHost(host: HTMLElement): string {
  const bar = host.firstElementChild;
  const height = Math.ceil(bar?.getBoundingClientRect().height ?? 0);
  host.style.height = Math.max(BAR_HEIGHT, height) + 'px';
  return host.style.height;
}

/** Custom hosts live outside the grid and never reserve grid space. */
export function createPaginationLayout(api: GridApi, options: GridOptions) {
  let top: HTMLElement | null = null;
  let bottom: HTMLElement | null = null;
  let owned: { viewport: HTMLElement; scroll: HTMLElement; priorBottom: string } | undefined;

  function ensureHosts(): void {
    if (top || bottom) return;
    const viewport = api.getMethod('dom', 'getViewport')?.() as HTMLElement | null;
    const scroll = api.getMethod('dom', 'getScrollContainer')?.() as HTMLElement | null;
    if (!viewport || !scroll) return;
    owned = { viewport, scroll, priorBottom: scroll.style.bottom };
    const position = options.pagination?.position ?? 'bottom';
    if (position !== 'bottom') top = createHost(viewport, 'top');
    if (position !== 'top') bottom = createHost(viewport, 'bottom');
  }

  function render(makeBar: () => HTMLElement): void {
    ensureHosts();
    const position = options.pagination?.position ?? 'bottom';
    if (top && position !== 'bottom') top.replaceChildren(makeBar());
    if (bottom && position !== 'top') bottom.replaceChildren(makeBar());
    if (!owned) return;
    if (top) {
      sizeHost(top);
      layoutViewportTop(owned.viewport);
    }
    if (bottom) owned.scroll.style.bottom = sizeHost(bottom);
  }

  function destroy(): void {
    top?.replaceChildren();
    bottom?.replaceChildren();
    if (owned) {
      top?.remove();
      bottom?.remove();
      if (top) layoutViewportTop(owned.viewport);
      if (bottom) owned.scroll.style.bottom = owned.priorBottom;
      owned = undefined;
    }
    top = bottom = null;
  }

  function setContainers(nextTop: HTMLElement | null, nextBottom: HTMLElement | null): void {
    destroy();
    top = nextTop;
    bottom = nextBottom;
  }

  return { render, destroy, setContainers };
}
