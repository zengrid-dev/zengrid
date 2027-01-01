import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Zengrid } from '@zengrid/core';
import type { GridEvents } from '@zengrid/core';
import { EVENT_PROP_MAP } from './event-map';
import {
  buildGridOptions,
  getEffectiveColumns,
  isFrontendMode,
  OPTION_PROP_KEYS,
  snapshotSyncOptions,
} from './options';
import {
  buildPluginRefMap,
  installMissingPlugins,
  requiresPluginRemount,
  syncGridProps,
  type SyncedState,
} from './sync';
import type { ZenGridProps } from './types';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * React wrapper around the core `Zengrid` class.
 *
 * - Mounts the grid onto an internal div (ref) after the component mounts.
 * - Installs plugins BEFORE `setData` (frontend mode only) and `render`.
 * - Appends new plugins in-place; performs a lifecycle-safe remount when a
 *   plugin is removed or replaced (core `PluginHost` has no unregister API),
 *   preserving the latest props/data refs and cleaning up stale listeners.
 * - Re-applies changed props (including `undefined` resets) on re-render.
 * - Destroys the grid on unmount (`destroy()` clears all event listeners).
 */
export const ZenGrid = forwardRef<Zengrid | null, ZenGridProps>(function ZenGrid(props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<Zengrid | null>(null);
  const [grid, setGrid] = useState<Zengrid | null>(null);
  const [pluginEpoch, setPluginEpoch] = useState(0);

  // Latest props, read synchronously by once-subscribed event handlers & remounts.
  const latestPropsRef = useRef(props);
  useIsomorphicLayoutEffect(() => {
    latestPropsRef.current = props;
  });

  // What was last pushed into the grid instance (null until mounted).
  const syncedRef = useRef<SyncedState | null>(null);

  useImperativeHandle<Zengrid | null, Zengrid | null>(ref, () => grid, [grid]);

  // Mount/unmount (+ lifecycle-safe remount on plugin removal/replacement).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialProps = latestPropsRef.current;
    const instance = new Zengrid(container, {
      ...buildGridOptions(initialProps),
      // Wrapper drives lifecycle (plugins -> setData -> render).
      autoRender: false,
    });

    for (const [event, propName] of Object.entries(EVENT_PROP_MAP)) {
      const handler = (payload: unknown) => {
        const callback = latestPropsRef.current[propName as keyof ZenGridProps];
        if (typeof callback === 'function') {
          (callback as (payload: unknown) => void)(payload);
        }
      };
      instance.on(event as keyof GridEvents, handler);
    }

    const initialPlugins = initialProps.plugins ?? [];
    installMissingPlugins(instance, initialPlugins);

    if (isFrontendMode(initialProps) && Array.isArray(initialProps.data)) {
      instance.setData(initialProps.data);
    }

    instance.render();

    gridRef.current = instance;
    syncedRef.current = {
      data: initialProps.data,
      columns: getEffectiveColumns(initialProps),
      options: snapshotSyncOptions(initialProps),
      pluginRefs: buildPluginRefMap(initialPlugins),
    };
    setGrid(instance);

    return () => {
      instance.destroy();
      gridRef.current = null;
      syncedRef.current = null;
      setGrid(null);
    };
  }, [pluginEpoch]);

  // Re-render sync: explicit dependency list skips className/style/callback churn.
  const syncDeps: unknown[] = [
    props.data,
    props.columns,
    props.rowCount,
    props.colCount,
    props.rowHeight,
    props.colWidth,
    props.options,
    props.plugins,
    ...OPTION_PROP_KEYS.map((key) => props[key]),
  ];

  useEffect(() => {
    const instance = gridRef.current;
    const synced = syncedRef.current;
    if (!instance || !synced) return;

    const currentProps = latestPropsRef.current;
    const nextPlugins = currentProps.plugins ?? [];
    if (requiresPluginRemount(synced.pluginRefs, nextPlugins)) {
      setPluginEpoch((epoch) => epoch + 1);
      return;
    }

    syncedRef.current = syncGridProps(instance, synced, currentProps);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, syncDeps);

  return (
    <div
      ref={containerRef}
      className={props.className}
      style={{ width: '100%', height: '100%', ...props.style }}
    />
  );
});
