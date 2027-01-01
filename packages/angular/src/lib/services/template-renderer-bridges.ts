import { ComponentRef, EmbeddedViewRef, TemplateRef, Type } from '@angular/core';
import type {
  CellRenderer,
  HeaderRenderParams,
  HeaderRenderer,
  RenderParams,
} from '@zengrid/core';
import type { ZenCellTemplateContext, ZenHeaderTemplateContext } from '../types';
import { TemplateBridgePool, appendNodes } from './template-bridge-pool';

export class TemplateRendererBridge implements CellRenderer {
  readonly cacheable = false;
  private readonly activeViews = new Map<HTMLElement, EmbeddedViewRef<ZenCellTemplateContext>>();

  constructor(
    private readonly pool: TemplateBridgePool,
    private readonly templateRef: TemplateRef<ZenCellTemplateContext>,
  ) {}

  render(element: HTMLElement, params: RenderParams): void {
    const existing = this.activeViews.get(element);
    if (existing) {
      this.update(element, params);
      return;
    }

    const context: ZenCellTemplateContext = {
      $implicit: params.value,
      value: params.value,
      cell: params.cell,
      row: params.rowData,
      column: params.column!,
      isSelected: params.isSelected,
    };

    const viewRef = this.pool.acquireView(this.templateRef, context);
    appendNodes(element, viewRef.rootNodes);
    this.activeViews.set(element, viewRef);
  }

  update(element: HTMLElement, params: RenderParams): void {
    const viewRef = this.activeViews.get(element);
    if (!viewRef) {
      this.render(element, params);
      return;
    }

    const ctx = viewRef.context;
    ctx.$implicit = params.value;
    ctx.value = params.value;
    ctx.cell = params.cell;
    ctx.row = params.rowData;
    ctx.column = params.column!;
    ctx.isSelected = params.isSelected;
    viewRef.detectChanges();
  }

  destroy(element: HTMLElement): void {
    const viewRef = this.activeViews.get(element);
    if (viewRef) {
      this.pool.releaseView(this.templateRef, viewRef);
      this.activeViews.delete(element);
    }
  }
}

export class ComponentRendererBridge implements CellRenderer {
  readonly cacheable = false;
  private readonly activeComponents = new Map<HTMLElement, ComponentRef<any>>();

  constructor(
    private readonly pool: TemplateBridgePool,
    private readonly componentType: Type<any>,
  ) {}

  render(element: HTMLElement, params: RenderParams): void {
    const existing = this.activeComponents.get(element);
    if (existing) {
      this.update(element, params);
      return;
    }

    const componentRef = this.pool.acquireComponent(this.componentType, element);
    componentRef.setInput('params', params);
    componentRef.changeDetectorRef.detectChanges();
    this.activeComponents.set(element, componentRef);
  }

  update(element: HTMLElement, params: RenderParams): void {
    const componentRef = this.activeComponents.get(element);
    if (!componentRef) {
      this.render(element, params);
      return;
    }
    componentRef.setInput('params', params);
    componentRef.changeDetectorRef.detectChanges();
  }

  destroy(element: HTMLElement): void {
    const componentRef = this.activeComponents.get(element);
    if (componentRef) {
      this.pool.releaseComponent(this.componentType, componentRef);
      this.activeComponents.delete(element);
    }
  }
}

export class HeaderTemplateRendererBridge implements HeaderRenderer {
  private readonly activeViews = new Map<HTMLElement, EmbeddedViewRef<ZenHeaderTemplateContext>>();

  constructor(
    private readonly pool: TemplateBridgePool,
    private readonly templateRef: TemplateRef<ZenHeaderTemplateContext>,
  ) {}

  render(element: HTMLElement, params: HeaderRenderParams): void {
    const existing = this.activeViews.get(element);
    if (existing) {
      this.update(element, params);
      return;
    }

    const context: ZenHeaderTemplateContext = {
      $implicit: params.column,
      column: params.column,
      sortState: params.sortDirection ?? null,
    };
    const viewRef = this.pool.acquireView(this.templateRef, context);
    appendNodes(element, viewRef.rootNodes);
    this.activeViews.set(element, viewRef);
  }

  update(element: HTMLElement, params: HeaderRenderParams): void {
    const viewRef = this.activeViews.get(element);
    if (!viewRef) {
      this.render(element, params);
      return;
    }
    const ctx = viewRef.context;
    ctx.$implicit = params.column;
    ctx.column = params.column;
    ctx.sortState = params.sortDirection ?? null;
    viewRef.detectChanges();
  }

  destroy(element: HTMLElement): void {
    const viewRef = this.activeViews.get(element);
    if (viewRef) {
      this.pool.releaseView(this.templateRef, viewRef);
      this.activeViews.delete(element);
    }
  }
}

export class HeaderComponentRendererBridge implements HeaderRenderer {
  private readonly activeComponents = new Map<HTMLElement, ComponentRef<any>>();

  constructor(
    private readonly pool: TemplateBridgePool,
    private readonly componentType: Type<any>,
  ) {}

  render(element: HTMLElement, params: HeaderRenderParams): void {
    const existing = this.activeComponents.get(element);
    if (existing) {
      this.update(element, params);
      return;
    }
    const componentRef = this.pool.acquireComponent(this.componentType, element);
    componentRef.setInput('params', params);
    componentRef.changeDetectorRef.detectChanges();
    this.activeComponents.set(element, componentRef);
  }

  update(element: HTMLElement, params: HeaderRenderParams): void {
    const componentRef = this.activeComponents.get(element);
    if (!componentRef) {
      this.render(element, params);
      return;
    }
    componentRef.setInput('params', params);
    componentRef.changeDetectorRef.detectChanges();
  }

  destroy(element: HTMLElement): void {
    const componentRef = this.activeComponents.get(element);
    if (componentRef) {
      this.pool.releaseComponent(this.componentType, componentRef);
      this.activeComponents.delete(element);
    }
  }
}
