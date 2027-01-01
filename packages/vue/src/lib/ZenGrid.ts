import {
  defineComponent,
  h,
  inject,
  provide,
  onMounted,
  onBeforeUnmount,
  onUpdated,
  getCurrentInstance,
  type InjectionKey,
  type PropType,
} from 'vue';
import { gridAdapter, type GridOptions } from '@zengrid/core';
import { emits } from './events';
import { controller } from './controller';
import type { ZenGridInstance } from './types';

const config: InjectionKey<Partial<GridOptions>> = Symbol('ZenGrid defaults');

export function provideZenGrid(options: Partial<GridOptions>) {
  provide(config, options);
}

const keys = [
  ...gridAdapter.OPTION_PROP_KEYS,
  'data',
  'defaultData',
  'columns',
  'options',
  'plugins',
  'extensions',
  'rowHeight',
  'colWidth',
  'rowCount',
  'colCount',
  'selection',
  'sortState',
  'filterState',
  'currentPage',
] as const satisfies readonly (keyof gridAdapter.ZenGridProps)[];
type Input = Pick<gridAdapter.ZenGridProps, (typeof keys)[number]>;
type RuntimeProps = { [K in keyof Input]-?: { type: PropType<Input[K]>; default: undefined } };

// Absent booleans must stay undefined to inherit options and provider defaults.
const props = Object.fromEntries(
  keys.map((key) => [
    key,
    {
      type: /^enable|^(hideLastColumnBorder|autoResize)$/.test(key) ? Boolean : null,
      default: undefined,
    },
  ])
) as unknown as RuntimeProps;

const component = defineComponent({
  name: 'ZenGrid',
  inheritAttrs: false,
  props,
  emits,
  setup(input, { emit, attrs, expose, slots }) {
    const owner = getCurrentInstance()!;
    const defaults = inject(config, {});
    const c = controller(
      input,
      defaults,
      slots,
      emit,
      () => !!owner.vnode.props?.['onUpdate:data']
    );
    expose({ grid: c.instance });
    onMounted(c.sync);
    onUpdated(c.sync);
    onBeforeUnmount(c.dispose);
    return () => {
      c.prepare();
      const { style, class: className, ...rest } = attrs;
      const a11y = input.enableA11y ?? input.options?.enableA11y ?? defaults.enableA11y;
      return [
        h(
          'div',
          {
            class: className,
            style: [{ height: '100%', width: '100%', position: 'relative' }, style],
          },
          [
            h('div', {
              role: a11y === false ? undefined : 'grid',
              ...rest,
              ref: c.host,
              style: { width: '100%', height: '100%' },
            }),
            slots.overlay?.(),
          ]
        ),
        ...c.bridge.render(),
      ];
    };
  },
});
export const ZenGrid = component as unknown as new () => ZenGridInstance;
