function height(element?: HTMLElement): number {
  if (!element || element.style.display === 'none') return 0;
  // Hidden grids still have explicit pixel heights for the header and pager.
  const pixels = element.style.height;
  return element.offsetHeight || (pixels.endsWith('px') ? Number.parseFloat(pixels) : 0);
}

/** Stack the grid's top bands in visual order, independent of plugin attachment order. */
export function layoutViewportTop(viewport: HTMLElement): void {
  let header: HTMLElement | undefined;
  let chips: HTMLElement | undefined;
  let pager: HTMLElement | undefined;
  let pinned: HTMLElement | undefined;
  let scroll: HTMLElement | undefined;
  // Only inspect the viewport's own bands, never cells or nested grids.
  for (const child of Array.from(viewport.children) as HTMLElement[]) {
    const classes = child.classList;
    if (classes.contains('zg-header')) header = child;
    else if (classes.contains('zg-filter-chip-bar')) chips = child;
    else if (classes.contains('zg-pagination-host--top')) pager = child;
    else if (classes.contains('zg-pinned-top')) pinned = child;
    else if (classes.contains('zg-scroll-container')) scroll = child;
  }

  const headerEnd = height(header);
  const chipsEnd = headerEnd + height(chips);
  const rowsTop = chipsEnd + height(pager) + 'px';
  if (chips) chips.style.top = headerEnd + 'px';
  if (pager) pager.style.top = chipsEnd + 'px';
  if (pinned) pinned.style.top = rowsTop;
  if (scroll) scroll.style.top = rowsTop;
}
