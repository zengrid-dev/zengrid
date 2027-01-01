import { markRaw, nextTick, shallowRef, toRaw, type ShallowRef, type Slots } from 'vue';
import { gridAdapter, type GridOptions, type Zengrid } from '@zengrid/core';
import { SlotBridge } from './slots';
import { listeners } from './events';
import { resolveColumns } from './columns';

type Props = gridAdapter.ZenGridProps;

export function controller(
  props: Props,
  defaults: Partial<GridOptions>,
  slots: Slots,
  emit: (event: string, payload: unknown) => void,
  wantsData: () => boolean
) {
  const host: ShallowRef<HTMLDivElement | undefined> = shallowRef();
  const instance: ShallowRef<Zengrid | null> = shallowRef(null);
  const bridge = new SlotBridge(slots);
  const resolve = resolveColumns(bridge);
  const initial = props.defaultData;
  let mounted: gridAdapter.Mounted | undefined;
  let scheduled = false;
  const models = {
    applying: false,
    reconcile() {
      if (scheduled) return;
      scheduled = true;
      void nextTick(() => {
        scheduled = false;
        if (mounted) sync();
      });
    },
  };
  const events = listeners(emit, () => (models.applying ? null : instance.value), wantsData);
  const latest: { current: Props } = { current: {} };
  function pageChanged(page: number, size: number) {
    (props.onPageChange ?? props.options?.onPageChange ?? defaults.onPageChange)?.(page, size);
    if (!models.applying) {
      emit('update:currentPage', page);
      if (props.currentPage !== undefined) models.reconcile();
    }
  }
  function prepare() {
    const options = { ...defaults, ...props.options };
    const columns = resolve(
      props.columns,
      props.columns ? undefined : slots.default?.(),
      options.columns,
      Object.keys(slots)
    );
    latest.current = {
      ...props,
      ...events.handlers,
      onPageChange: pageChanged,
      options,
      columns,
      data: toRaw(props.data),
      defaultData: toRaw(initial),
    };
  }
  function dispose() {
    const old = mounted;
    mounted = undefined;
    instance.value = null;
    old?.dispose();
  }
  function sync() {
    if (!host.value) return;
    const input = latest.current;
    models.applying = true;
    let ready = false;
    try {
      if (mounted && mounted.synced.data !== input.data && events.accept(input.data)) {
        mounted.synced.data = input.data;
      }
      if (!mounted || gridAdapter.needsReplacement(mounted.synced, input)) {
        const saved = mounted && gridAdapter.preserve(mounted, input);
        dispose();
        mounted = gridAdapter.createGrid(
          host.value,
          latest,
          models,
          (g) => bridge.connect(g),
          saved
        );
        instance.value = markRaw(mounted.grid);
        ready = true;
      } else {
        mounted.extensions.update(input.extensions);
        mounted.synced = gridAdapter.syncGridProps(mounted.grid, mounted.synced, input);
        gridAdapter.applyModels(mounted.grid, input);
      }
    } finally {
      models.applying = false;
    }
    if (ready) emit('ready', instance.value);
  }
  return { prepare, sync, dispose, host, instance, bridge };
}
