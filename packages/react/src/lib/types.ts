import type { gridAdapter } from '@zengrid/core';
import type { AriaAttributes, CSSProperties, ReactNode } from 'react';
import type { GridComponents } from './portals';

export type { GridExtension } from '@zengrid/core';
export type ZenGridEventProps = gridAdapter.ZenGridEventProps;
export type ZenGridProps = gridAdapter.ZenGridProps & AriaAttributes & {
  components?: GridComponents;
  overlay?: ReactNode;
  className?: string;
  style?: CSSProperties;
};
