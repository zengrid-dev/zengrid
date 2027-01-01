import { buildQueryState, buildRangeQueryPaginationState } from '../features/query/query-state';
import { getQueryStateSignature } from '../features/query/query-signature';
import type { DataLoadRequest, DataLoadResponse, QueryState } from '../types';
import {
  LRUCache,
  OperationModeManager,
  PagedChunkStore,
  type OperationModeConfig,
} from '@zengrid/shared';
import type { EventEmitter } from '../events/event-emitter';
import type { GridEvents } from '../events/grid-events';

function createAbortError(message: string): Error {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

/**
 * Data manager options
 */
export interface DataManagerOptions {
  /**
   * Initial row count
   */
  rowCount: number;

  /**
   * Event emitter for grid events
   */
  events?: EventEmitter<GridEvents>;

  /**
   * Data operation mode configuration
   */
  modeConfig: OperationModeConfig<(request: DataLoadRequest) => Promise<DataLoadResponse>>;

  /**
   * Rows per sparse chunk page in backend mode (default: 256)
   */
  pageSize?: number;

  /**
   * Maximum unpinned pages retained in backend sparse storage (default: 64)
   */
  maxPages?: number;
}

/**
 * DataManager - Manages data loading in frontend or backend mode
 *
 * **Frontend Mode** (default):
 * - All data loaded in memory via setData()
 * - Filtering and sorting applied in-memory
 * - Fast operations, suitable for datasets that fit in memory
 *
 * **Backend Mode**:
 * - Data loaded on-demand via onDataRequest callback
 * - Filtering and sorting delegated to server
 * - Ideal for large datasets, server-side pagination
 *
 * **Auto Mode**:
 * - Uses backend if onDataRequest callback is provided
 * - Falls back to frontend mode otherwise
 *
 * @example Frontend Mode
 * ```typescript
 * const dataManager = new DataManager({
 *   rowCount: 100000,
 *   modeConfig: { mode: 'frontend' },
 * });
 *
 * dataManager.setData(allData);
 * ```
 *
 * @example Backend Mode
 * ```typescript
 * const dataManager = new DataManager({
 *   rowCount: 1000000,
 *   modeConfig: {
 *     mode: 'backend',
 *     callback: async (request) => {
 *       const response = await fetch('/api/data', {
 *         method: 'POST',
 *         body: JSON.stringify(request),
 *       });
 *       return response.json();
 *     },
 *   },
 * });
 *
 * // Data loaded automatically when needed
 * await dataManager.loadRange(0, 100);
 * ```
 */
export class DataManager extends OperationModeManager<
  (request: DataLoadRequest) => Promise<DataLoadResponse>
> {
  private rowCount: number;
  private events?: EventEmitter<GridEvents>;
  private data: any[][] = [];
  private backendStore: PagedChunkStore<any[]> | null = null;
  private cachedRanges: LRUCache<string, any[][]>;
  private totalRows: number = 0;
  private pendingRequests: Map<string, Promise<void>> = new Map();
  private requestControllers: Map<string, AbortController> = new Map();
  private activeControllers: Set<AbortController> = new Set();
  private activeLoadStartTime: number = 0;
  private maxCacheSize: number = 100; // Maximum cached ranges
  private requestSequence: number = 0;
  private generation: number = 0;
  private destroyed: boolean = false;

  constructor(options: DataManagerOptions) {
    super(options.modeConfig, { rowCount: options.rowCount });
    this.rowCount = Math.max(0, options.rowCount || 0);
    this.events = options.events;
    this.totalRows = Math.max(0, options.rowCount || 0);
    this.cachedRanges = new LRUCache<string, any[][]>({
      capacity: this.maxCacheSize,
      trackStats: true,
    });

    if (this.isBackendMode()) {
      this.backendStore = new PagedChunkStore<any[]>({
        pageSize: options.pageSize ?? 256,
        maxPages: options.maxPages ?? 64,
      });
    }
  }

  /**
   * Set data (frontend mode)
   */
  setData(data: any[][]): void {
    if (this.destroyed) return;
    // Validate input
    if (!data) {
      console.warn('setData() called with null/undefined. Using empty array.');
      data = [];
    }

    if (!Array.isArray(data)) {
      console.error('setData() requires 2D array. Received:', typeof data);
      throw new TypeError('Data must be a 2D array');
    }

    if (this.isBackendMode()) {
      console.warn(
        'setData() called in backend mode. Data will be stored but not used unless mode changes.'
      );
    }

    // Validate that it's actually a 2D array
    if (data.length > 0 && !Array.isArray(data[0])) {
      console.error('setData() requires 2D array. First element is not an array.');
      throw new TypeError('Data must be a 2D array (array of arrays)');
    }

    this.data = data;
    this.rowCount = data.length;
    this.totalRows = data.length;

    // Clear cache when new data is set
    this.clearCache();

    if (this.events) {
      this.events.emit('data:load', {
        rowCount: this.rowCount,
        colCount: data[0]?.length ?? 0,
      });
    }
  }

  /**
   * Get all data (frontend mode)
   */
  getData(): any[][] {
    return this.data;
  }

  /**
   * Get value at specific cell
   */
  getValue(row: number, col: number): any {
    if (this.isFrontendMode()) {
      return this.data[row]?.[col];
    }

    if (row < 0 || !Number.isInteger(row)) return undefined;
    return this.backendStore?.get(row)?.[col];
  }

  /**
   * Get row data
   */
  getRow(row: number): any[] {
    if (this.isFrontendMode()) {
      return this.data[row] ?? [];
    }

    if (row < 0 || !Number.isInteger(row)) return [];
    return this.backendStore?.get(row) ?? [];
  }

  /**
   * Check whether a row is currently loaded in memory
   */
  hasRow(row: number): boolean {
    if (row < 0 || !Number.isInteger(row)) return false;
    if (this.isFrontendMode()) {
      return Array.isArray(this.data[row]);
    }
    return this.backendStore?.has(row) ?? false;
  }

  /**
   * Return loaded rows for [startRow, endRow) without allocating dense arrays
   */
  getRange(startRow: number, endRow: number): Array<any[] | undefined> {
    const start = Math.max(0, Math.floor(startRow));
    const end = Math.max(start, Math.floor(endRow));
    if (end <= start) return [];
    if (this.isFrontendMode()) {
      return this.data.slice(start, end);
    }
    return this.backendStore?.getRange(start, end) ?? [];
  }

  /**
   * Find the contiguous sub-range of [startRow, endRow) that is not yet loaded
   */
  getMissingRange(
    startRow: number,
    endRow: number
  ): { startRow: number; endRow: number } | null {
    const start = Math.max(0, Math.floor(startRow));
    const end = this.totalRows > 0
      ? Math.min(this.totalRows, Math.max(start, Math.floor(endRow)))
      : Math.max(start, Math.floor(endRow));
    let missingStart = -1;
    let missingEnd = -1;

    for (let row = start; row < end; row += 1) {
      if (!this.hasRow(row)) {
        if (missingStart === -1) missingStart = row;
        missingEnd = row + 1;
      }
    }

    if (missingStart === -1 || missingEnd === -1) return null;
    return { startRow: missingStart, endRow: missingEnd };
  }

  /**
   * Current invalidation generation (increments on clearCache/cancel/destroy)
   */
  getGeneration(): number {
    return this.generation;
  }

  /**
   * Load data range (backend mode)
   */
  async loadRange(startRow: number, endRow: number, query?: QueryState): Promise<void> {
    if (this.destroyed) return;

    // In frontend mode, data is already loaded
    if (this.isFrontendMode()) {
      return;
    }

    // Validate backend mode setup
    if (!this.callback) {
      const error = new Error('Backend mode requires onDataRequest callback');
      if (this.events) {
        this.events.emit('error', {
          message: 'Backend mode not configured properly',
          error,
          context: { startRow, endRow },
        });
      }
      throw error;
    }

    // Validate and normalize input
    startRow = Math.max(0, Math.floor(startRow));
    endRow = Math.max(startRow, Math.floor(endRow));

    // Handle empty range
    if (startRow === endRow) {
      this.events?.emit('warning', {
        message: 'loadRange() called with empty range',
        context: { startRow, endRow },
      });
      return;
    }

    // Handle out of bounds (if totalRows is known)
    if (this.totalRows > 0 && startRow >= this.totalRows) {
      console.warn('loadRange() startRow exceeds totalRows:', {
        startRow,
        totalRows: this.totalRows,
      });
      return;
    }

    // Clamp endRow to totalRows if known
    if (this.totalRows > 0) {
      endRow = Math.min(endRow, this.totalRows);
    }

    const effectiveQuery =
      query ??
      buildQueryState({
        pagination: buildRangeQueryPaginationState(startRow, endRow),
      });

    // Generate cache key
    const cacheKey = `${startRow}-${endRow}-${getQueryStateSignature(effectiveQuery)}`;

    // Check cache first (LRUCache.get updates recency and hit/miss stats)
    const cachedData = this.cachedRanges.get(cacheKey);
    if (cachedData !== undefined) {
      this.mergeRangeData(startRow, cachedData);
      return;
    }

    // Check for pending request for same range
    const existingPending = this.pendingRequests.get(cacheKey);
    if (existingPending) {
      return existingPending;
    }

    // Create loading promise
    const loadPromise = this.executeLoadRange(startRow, endRow, effectiveQuery, cacheKey);

    // Track pending request
    this.pendingRequests.set(cacheKey, loadPromise);

    try {
      await loadPromise;
    } finally {
      // Only delete if this exact promise is still registered
      if (this.pendingRequests.get(cacheKey) === loadPromise) {
        this.pendingRequests.delete(cacheKey);
      }
    }
  }

  /**
   * Execute the actual data load request
   */
  private async executeLoadRange(
    startRow: number,
    endRow: number,
    query: QueryState,
    cacheKey: string
  ): Promise<void> {
    const loadStartTime = Date.now();
    const requestGeneration = this.generation;
    const requestId = ++this.requestSequence;
    const controller = new AbortController();
    const isFirstActive = this.activeControllers.size === 0;
    this.activeControllers.add(controller);
    this.requestControllers.set(cacheKey, controller);

    if (isFirstActive) {
      this.activeLoadStartTime = loadStartTime;
      this.events?.emit('loading:start', {
        timestamp: loadStartTime,
        message: `Loading rows ${startRow}-${endRow}...`,
      });
    }

    // Emit before-load event
    this.events?.emit('data:load', {
      rowCount: endRow - startRow,
      colCount: 0,
    });

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let abortListener: EventListener | null = null;

    const request: DataLoadRequest = {
      startRow,
      endRow,
      requestId,
      signal: controller.signal,
      query,
    };

    try {
      // Call backend with timeout and cancellation support
      const timeoutMs = 30000; // 30 second timeout
      const abortPromise = new Promise<never>((_, reject) => {
        if (controller.signal.aborted) {
          reject(createAbortError(`Data load cancelled for rows ${startRow}-${endRow}`));
          return;
        }

        abortListener = () => {
          reject(createAbortError(`Data load cancelled for rows ${startRow}-${endRow}`));
        };
        controller.signal.addEventListener('abort', abortListener, { once: true });
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Data load timeout')), timeoutMs);
      });

      const response = await Promise.race([this.callback!(request), timeoutPromise, abortPromise]);

      // Ignore responses if destroyed, aborted, or from an invalidated generation.
      // Independent concurrent requests in the SAME generation are both accepted!
      if (this.destroyed || controller.signal.aborted || requestGeneration !== this.generation) {
        return;
      }

      // Validate response
      this.validateLoadResponse(response, startRow, endRow);

      // Update total row count from response
      if (typeof response.totalRows === 'number' && response.totalRows >= 0) {
        this.totalRows = response.totalRows;
        this.rowCount = response.totalRows;
      }

      // Handle empty response
      if (!response.data || response.data.length === 0) {
        this.events?.emit('warning', {
          message: 'Backend returned empty data for range',
          context: { startRow, endRow },
        });
        this.mergeRangeData(startRow, []);
      } else {
        // Merge loaded data
        this.mergeRangeData(response.startRow, response.data);

        // Cache the range (LRU with capacity limit)
        this.cachedRanges.set(cacheKey, response.data);
      }

      // Emit after-load event
      if (this.events) {
        this.events.emit('data:load', {
          rowCount: response.data?.length ?? 0,
          colCount: response.data?.[0]?.length ?? 0,
        });
      }
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) {
        throw isAbortError(error)
          ? error
          : createAbortError(`Data load cancelled for rows ${startRow}-${endRow}`);
      }

      if (this.destroyed || requestGeneration !== this.generation) return;

      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Failed to load data range:', errorMessage, { startRow, endRow });

      if (this.events) {
        this.events.emit('error', {
          message: `Failed to load data range: ${errorMessage}`,
          error: error as Error,
          context: { startRow, endRow, query },
        });
      }

      throw error;
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      if (abortListener) {
        controller.signal.removeEventListener('abort', abortListener);
      }
      if (this.requestControllers.get(cacheKey) === controller) {
        this.requestControllers.delete(cacheKey);
      }

      const wasActive = this.activeControllers.delete(controller);
      if (wasActive && !this.destroyed && this.activeControllers.size === 0) {
        const now = Date.now();
        this.events?.emit('loading:end', {
          timestamp: now,
          duration: now - this.activeLoadStartTime,
        });
      }
    }
  }

  /**
   * Validate load response
   */
  private validateLoadResponse(
    response: DataLoadResponse,
    requestedStart: number,
    _requestedEnd: number
  ): void {
    if (!response) {
      throw new Error('Backend returned null/undefined response');
    }

    if (typeof response.totalRows !== 'number' || response.totalRows < 0) {
      throw new Error(`Invalid totalRows in response: ${response.totalRows}`);
    }

    if (typeof response.startRow !== 'number' || response.startRow < 0) {
      throw new Error(`Invalid startRow in response: ${response.startRow}`);
    }

    if (typeof response.endRow !== 'number' || response.endRow < response.startRow) {
      throw new Error(`Invalid endRow in response: ${response.endRow}`);
    }

    if (!Array.isArray(response.data)) {
      throw new Error('Response data must be an array');
    }

    // Warn if response doesn't match request
    if (response.startRow !== requestedStart) {
      console.warn('Response startRow differs from request:', {
        requested: requestedStart,
        received: response.startRow,
      });
    }

    // Validate data is 2D array
    if (response.data.length > 0 && !Array.isArray(response.data[0])) {
      throw new Error('Response data must be a 2D array');
    }
  }

  /**
   * Merge loaded range data into sparse backend store or frontend array
   */
  private mergeRangeData(startRow: number, rangeData: any[][]): void {
    if (this.isBackendMode() && this.backendStore) {
      for (let i = 0; i < rangeData.length; i++) {
        this.backendStore.set(startRow + i, rangeData[i]);
      }
      return;
    }

    const requiredLength = startRow + rangeData.length;
    if (this.data.length < requiredLength) {
      this.data.length = requiredLength;
    }
    for (let i = 0; i < rangeData.length; i++) {
      this.data[startRow + i] = rangeData[i];
    }
  }

  /**
   * Clear cache (e.g., after sort/filter changes)
   */
  clearCache(): void {
    this.generation += 1;
    this.cachedRanges.clear();
    this.backendStore?.clear();
  }

  /**
   * Get total row count
   */
  getTotalRows(): number {
    return this.totalRows;
  }

  /**
   * Update row count
   */
  updateRowCount(rowCount: number): void {
    if (this.destroyed) return;

    const newCount = Math.max(0, rowCount || 0);
    const previousTotal = this.totalRows;
    this.rowCount = newCount;
    this.totalRows = newCount;

    // If reducing row count, clear cache as cached pages may be invalid
    if (newCount < previousTotal) {
      this.clearCache();
    }

    if (this.isFrontendMode() && newCount < this.data.length) {
      this.data.length = newCount;
    }
  }

  /**
   * Check if data is currently loading
   */
  isDataLoading(): boolean {
    return this.activeControllers.size > 0 || this.pendingRequests.size > 0;
  }

  /**
   * Get number of pending requests
   */
  getPendingRequestCount(): number {
    return this.pendingRequests.size;
  }

  /**
   * Cancel all pending requests
   */
  cancelPendingRequests(): void {
    this.generation += 1;
    const hadActive = this.activeControllers.size > 0;
    const controllers = Array.from(this.requestControllers.values());
    this.requestControllers.clear();
    this.pendingRequests.clear();
    this.activeControllers.clear();

    for (const controller of controllers) {
      controller.abort();
    }

    if (hadActive && !this.destroyed) {
      const now = Date.now();
      this.events?.emit('loading:end', {
        timestamp: now,
        duration: now - this.activeLoadStartTime,
      });
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): {
    size: number;
    maxSize: number;
    hitRate: number;
  } {
    const stats = this.cachedRanges.getStats();
    return {
      size: stats.size,
      maxSize: this.maxCacheSize,
      hitRate: stats.hitRate,
    };
  }

  /**
   * Set maximum cache size
   */
  setMaxCacheSize(size: number): void {
    this.maxCacheSize = Math.max(1, Math.floor(size));
    const nextCache = new LRUCache<string, any[][]>({
      capacity: this.maxCacheSize,
      trackStats: true,
    });
    const entries = this.cachedRanges.entries();
    // Preserve most-recently-used entries up to new capacity (entries() is MRU->LRU)
    for (let i = Math.min(entries.length, this.maxCacheSize) - 1; i >= 0; i--) {
      const [key, entry] = entries[i];
      nextCache.set(key, entry.value);
    }
    this.cachedRanges = nextCache;
  }

  /**
   * Destroy data manager
   */
  destroy(): void {
    this.destroyed = true;
    this.cancelPendingRequests();
    this.data = [];
    this.backendStore?.clear();
    this.cachedRanges.clear();
    this.totalRows = 0;
    this.rowCount = 0;
  }
}
