import { defineComponent, Fragment, isVNode, camelize, type VNodeProps } from 'vue';
import type { ColumnDef } from '@zengrid/core';
import type { SlotBridge } from './slots';

export const ZenColumn = defineComponent({
  name: 'ZenColumn',
  render: () => null,
}) as unknown as new () => { $props: ColumnDef & VNodeProps };

function collect(nodes: unknown, result: ColumnDef[]) {
  if (Array.isArray(nodes)) {
    for (const node of nodes) collect(node, result);
  } else if (isVNode(nodes)) {
    if (nodes.type === Fragment) collect(nodes.children, result);
    if (nodes.type !== ZenColumn || !nodes.props) return;
    const def: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(nodes.props)) {
      if (key === 'key' || key === 'ref') continue;
      def[camelize(key)] =
        value === '' && ['sortable', 'editable', 'filterable', 'resizable'].includes(key)
          ? true
          : value;
    }
    if (typeof def.field !== 'string') throw new Error('ZenColumn requires a field');
    result.push(def as unknown as ColumnDef);
  }
}

function sameColumn(a: ColumnDef, b: ColumnDef) {
  const keys = Object.keys(a) as (keyof ColumnDef)[];
  return keys.length === Object.keys(b).length && keys.every((k) => Object.is(a[k], b[k]));
}

export function resolveColumns(bridge: SlotBridge) {
  let prior: ColumnDef[] | undefined;
  let result: ColumnDef[] | undefined;
  let keys = '';
  return (
    explicit: ColumnDef[] | undefined,
    children: unknown,
    fallback: ColumnDef[] | undefined,
    slots: string[]
  ) => {
    let columns = explicit;
    if (!columns && children) {
      const defs: ColumnDef[] = [];
      collect(children, defs);
      if (defs.length)
        columns =
          prior && prior.length === defs.length && prior.every((d, i) => sameColumn(d, defs[i]))
            ? prior
            : defs;
    }
    columns ??= fallback;
    const names = JSON.stringify(slots);
    if (prior !== columns || keys !== names) {
      keys = names;
      prior = columns;
      result = slots.some((name) => /^(cell|editor|header)-/.test(name))
        ? columns?.map((c) => bridge.column(c))
        : columns;
    }
    return result;
  };
}
