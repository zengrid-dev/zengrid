import type { ViewportModel } from '../../features/viewport/viewport-model';
import type { VirtualScroller } from '../../rendering/virtual-scroller';
export interface InfiniteScrollDOM {
  updateCanvasSize(width: number, height: number): void;
}

export interface InfiniteScrollPluginOptions {
  enabled: boolean;
  threshold?: number;
  enableSlidingWindow?: boolean;
  windowSize?: number;
  pruneThreshold?: number;
  onLoadMoreRows: (currentRowCount: number) => Promise<any[][]>;
  onDataPruned?: (rowsRemoved: number, virtualOffset: number) => void;
  getViewportModel: () => ViewportModel;
  getScroller: () => VirtualScroller | null;
  getDOM: () => InfiniteScrollDOM | null;
  setData: (data: any[][]) => void;
  refresh: () => void;
  getState: () => { data: any[][]; rowCount: number };
  setRowCount: (count: number) => void;
}
