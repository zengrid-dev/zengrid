import { GridPortals, PortalOutlet } from './portals';
import { getEffectiveColumns } from './options';
import { applyModels } from './models';
import {
  forwardRef,
  type ForwardRefExoticComponent,
  type RefAttributes,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type { Zengrid } from '@zengrid/core';
import { createGrid, needsReplacement, preserve, type Mounted } from './lifecycle';
import { syncGridProps } from './sync';
import type { ZenGridProps } from './types';

const useLayout = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const classes = (value?: string) => value?.split(/\s+/).filter(Boolean) ?? [];

// Keep the emitted declaration on public imports, even when Core is linked locally.
type Component = ForwardRefExoticComponent<ZenGridProps & RefAttributes<Zengrid | null>>;
export const ZenGrid: Component = forwardRef<Zengrid | null, ZenGridProps>(function ZenGrid(input, ref) {
  const [portals] = useState(() => new GridPortals());
  const definitions = getEffectiveColumns(input);
  const components = input.components;
  const columns = useMemo(
    () =>
      components
        ? definitions?.map((def) => portals.column(def, components[def.field]))
        : definitions,
    [components, definitions, portals]
  );
  const defaultData = useRef(input.defaultData);
  const props = { ...input, columns, defaultData: defaultData.current };
  const [, reconcile] = useReducer((v: number) => v + 1, 0);
  const [models] = useState(() => ({ applying: false, reconcile }));
  const container = useRef<HTMLDivElement>(null);
  const initialClass = useRef(props.className);
  const previousClass = useRef(props.className);
  const latest = useRef(props);
  const mounted = useRef<Mounted | null>(null);
  const [revision, setRevision] = useState(0);

  useLayout(
    () => () => {
      const previous = mounted.current;
      mounted.current = null;
      previous?.dispose();
    },
    []
  );

  useLayout(() => {
    latest.current = props;
    const host = container.current!;
    if (previousClass.current !== props.className) {
      host.classList.remove(...classes(previousClass.current));
      host.classList.add(...classes(props.className));
      previousClass.current = props.className;
    }
    const connect = (grid: Zengrid) => portals.connect(grid, () => latest.current.components);
    models.applying = true;
    try {
      const previous = mounted.current;
      if (!previous) {
        mounted.current = createGrid(host, latest, models, connect);
      } else if (needsReplacement(previous.synced, props)) {
        const saved = preserve(previous, props);
        mounted.current = null;
        previous.dispose();
        mounted.current = createGrid(host, latest, models, connect, saved);
        setRevision((value) => value + 1);
      } else {
        previous.extensions.update(props.extensions);
        previous.synced = syncGridProps(previous.grid, previous.synced, props);
        applyModels(previous.grid, props);
      }
    } finally {
      models.applying = false;
    }
  });

  useImperativeHandle(ref, () => mounted.current!.grid, [revision]);

  const aria = Object.fromEntries(Object.entries(props).filter(([key]) => key.startsWith('aria-')));
  return (
    <>
      <div
        ref={container}
        className={initialClass.current}
        role={(props.enableA11y ?? props.options?.enableA11y) === false ? undefined : 'grid'}
        {...aria}
        style={{ width: '100%', height: '100%', ...props.style }}
      >
        {props.overlay}
      </div>
      <PortalOutlet host={portals} />
    </>
  );
});
