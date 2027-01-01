import { VirtualScroller } from './virtual-scroller';
import { VariableHeightProvider } from '../height-provider/variable-height-provider';
import { SegmentTreeHeightProvider } from '../height-provider/segment-tree-height-provider';
import { VariableWidthProvider } from '../width-provider/variable-width-provider';
import { UniformWidthProvider } from '../width-provider/uniform-width-provider';

describe('VirtualScroller scale compression & dynamic provider sync', () => {
  it('compresses scroll height for 1M+ rows while preserving start and end visible rows', () => {
    const rowCount = 1_000_000;
    const rowHeight = 30;
    const vpHeight = 600;
    const scroller = new VirtualScroller({
      rowCount,
      colCount: 10,
      rowHeight,
      colWidth: 100,
      viewportWidth: 800,
      viewportHeight: vpHeight,
      overscanRows: 0,
      overscanCols: 0,
    });

    const trueTotalHeight = rowCount * rowHeight; // 30,000,000 px
    expect(scroller.getTotalHeight()).toBe(trueTotalHeight);
    expect(scroller.getScrollHeight()).toBeLessThan(17_895_697);
    expect(scroller.isCompressed()).toBe(true);
    expect(scroller.getCompressionRatio()).toBeLessThan(1);

    // Top maps to row 0
    const topRange = scroller.calculateVisibleRange(0, 0);
    expect(topRange.startRow).toBe(0);

    // Middle maps near row 500,000
    const domMaxScroll = scroller.getScrollHeight() - vpHeight;
    const midRange = scroller.calculateVisibleRange(domMaxScroll / 2, 0);
    expect(midRange.startRow).toBeGreaterThan(490_000);
    expect(midRange.startRow).toBeLessThan(510_000);

    // Bottom maps all the way to the very last row
    const bottomRange = scroller.calculateVisibleRange(domMaxScroll, 0);
    expect(bottomRange.endRow).toBe(rowCount);

    // Round-trip mapping preserves endpoints
    expect(scroller.virtualOffsetToScrollOffset(0)).toBe(0);
    expect(scroller.virtualOffsetToScrollOffset(trueTotalHeight - vpHeight)).toBeCloseTo(
      domMaxScroll,
      3
    );
  });

  it('keeps ratio 1 when total height is within browser max scroll height', () => {
    const scroller = new VirtualScroller({
      rowCount: 100,
      colCount: 5,
      rowHeight: 30,
      viewportWidth: 800,
      viewportHeight: 600,
    });
    expect(scroller.isCompressed()).toBe(false);
    expect(scroller.getCompressionRatio()).toBe(1);
    expect(scroller.getScrollHeight()).toBe(3000);
  });

  it('syncs VariableHeightProvider on setRowCount grow & shrink', () => {
    const provider = new VariableHeightProvider([20, 30, 40]);
    const scroller = new VirtualScroller({
      rowCount: 3,
      colCount: 2,
      heightProvider: provider,
      viewportWidth: 400,
      viewportHeight: 200,
    });

    scroller.setRowCount(5);
    expect(provider.length).toBe(5);
    expect(scroller.getRowHeight(3)).toBe(30);
    expect(scroller.getRowHeight(4)).toBe(30);
    expect(scroller.getTotalHeight()).toBe(150);

    scroller.setRowCount(2);
    expect(provider.length).toBe(2);
    expect(scroller.getTotalHeight()).toBe(50);
  });

  it('syncs SegmentTreeHeightProvider on setRowCount grow, shrink, and zero', () => {
    const provider = new SegmentTreeHeightProvider(3, 25);
    const scroller = new VirtualScroller({
      rowCount: 3,
      colCount: 2,
      heightProvider: provider,
      viewportWidth: 400,
      viewportHeight: 200,
    });

    scroller.setRowCount(6);
    expect(provider.length).toBe(6);
    expect(scroller.getTotalHeight()).toBe(150);

    scroller.setRowCount(0);
    expect(provider.length).toBe(0);
    expect(scroller.getTotalHeight()).toBe(0);

    scroller.setRowCount(2);
    expect(provider.length).toBe(2);
    expect(scroller.getTotalHeight()).toBe(50);
  });

  it('syncs VariableWidthProvider and UniformWidthProvider from colCount 0', () => {
    const uniform = new UniformWidthProvider(120, 0);
    const s1 = new VirtualScroller({
      rowCount: 10,
      colCount: 0,
      widthProvider: uniform,
      viewportWidth: 400,
      viewportHeight: 200,
    });
    expect(() => s1.setColCount(4)).not.toThrow();
    expect(s1.getColWidth(0)).toBe(120);
    expect(s1.getTotalWidth()).toBe(480);

    const variable = new VariableWidthProvider([80, 120]);
    const s2 = new VirtualScroller({
      rowCount: 10,
      colCount: 2,
      widthProvider: variable,
      viewportWidth: 400,
      viewportHeight: 200,
    });
    s2.setColCount(4);
    expect(variable.length).toBe(4);
    expect(s2.getTotalWidth()).toBe(400);
    s2.setColCount(1);
    expect(variable.length).toBe(1);
    expect(s2.getTotalWidth()).toBe(80);
  });
});
