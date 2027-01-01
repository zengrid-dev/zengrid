import type { RenderingRuntime } from './runtime';
/**
 * Threshold for detecting fast scroll (pixels per millisecond)
 */
const FAST_SCROLL_VELOCITY_THRESHOLD = 2;

export function bindScroll(rt: RenderingRuntime, renderPinned: () => void) {
  const {
    store,
    opts: { events, options, state },
  } = rt;
  // Scroll velocity tracking
  let lastScrollTop = 0;
  let lastScrollLeft = 0;
  let lastScrollTime = 0;
  let scrollVelocity = { vertical: 0, horizontal: 0 };
  store.action(
    'rendering:handleScroll',
    (scrollTop: number, scrollLeft: number) => {
      const now = performance.now();
      const deltaTime = now - lastScrollTime;

      if (deltaTime > 0) {
        const deltaY = Math.abs(scrollTop - lastScrollTop);
        const deltaX = Math.abs(scrollLeft - lastScrollLeft);
        scrollVelocity.vertical = deltaY / deltaTime;
        scrollVelocity.horizontal = deltaX / deltaTime;
      }

      lastScrollTop = scrollTop;
      lastScrollLeft = scrollLeft;
      lastScrollTime = now;

      state.scrollPosition = { top: scrollTop, left: scrollLeft };

      const visibleRange = rt.scroller?.calculateVisibleRange(scrollTop, scrollLeft) ?? {
        startRow: 0,
        endRow: 0,
        startCol: 0,
        endCol: 0,
      };

      events.emit('scroll' as any, {
        scrollTop,
        scrollLeft,
        visibleRange,
        firstRow: visibleRange.startRow,
        lastRow: visibleRange.endRow - 1,
        renderedNodes: rt.pool?.stats.active ?? 0,
      });

      const isFastScroll =
        scrollVelocity.vertical > FAST_SCROLL_VELOCITY_THRESHOLD ||
        scrollVelocity.horizontal > FAST_SCROLL_VELOCITY_THRESHOLD;

      if (isFastScroll) {
        if (rt.rafId !== null) {
          cancelAnimationFrame(rt.rafId);
          rt.rafId = null;
        }
        if (rt.positioner) rt.positioner.renderVisibleCells(scrollTop, scrollLeft);
        renderPinned();
        if (options.onScroll) options.onScroll(scrollTop, scrollLeft);
      } else {
        if (rt.rafId !== null) return;
        rt.rafId = requestAnimationFrame(() => {
          rt.rafId = null;
          if (!rt.positioner) return;
          rt.positioner.renderVisibleCells(scrollTop, scrollLeft);
          renderPinned();
          if (options.onScroll) options.onScroll(scrollTop, scrollLeft);
        });
      }
    },
    'rendering'
  );
}
