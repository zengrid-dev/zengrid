import {
  ApplicationRef,
  EnvironmentInjector,
  Injectable,
  Injector,
  TemplateRef,
  Type,
  inject,
} from '@angular/core';
import type { CellEditor, CellRenderer, HeaderRenderer } from '@zengrid/core';
import type {
  ZenCellTemplateContext,
  ZenEditorTemplateContext,
  ZenHeaderTemplateContext,
} from '../types';
import { TemplateBridgePool, type TemplateBridgePoolStats } from './template-bridge-pool';
import {
  ComponentRendererBridge,
  HeaderComponentRendererBridge,
  HeaderTemplateRendererBridge,
  TemplateRendererBridge,
} from './template-renderer-bridges';
import { ComponentEditorBridge, TemplateEditorBridge } from './template-editor-bridges';

/**
 * Component-scoped bridge between Angular templates/components and ZenGrid
 * renderers/editors. Provided on `ZenGridComponent` so multiple grid instances
 * never share pools or cross-destroy each other's views.
 */
@Injectable()
export class TemplateBridgeService {
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(Injector);
  private readonly envInjector = inject(EnvironmentInjector);
  private readonly pool = new TemplateBridgePool(this.appRef, this.injector, this.envInjector);

  createTemplateRenderer(templateRef: TemplateRef<ZenCellTemplateContext>): CellRenderer {
    return new TemplateRendererBridge(this.pool, templateRef);
  }

  createComponentRenderer(componentType: Type<any>): CellRenderer {
    return new ComponentRendererBridge(this.pool, componentType);
  }

  createHeaderTemplateRenderer(templateRef: TemplateRef<ZenHeaderTemplateContext>): HeaderRenderer {
    return new HeaderTemplateRendererBridge(this.pool, templateRef);
  }

  createHeaderComponentRenderer(componentType: Type<any>): HeaderRenderer {
    return new HeaderComponentRendererBridge(this.pool, componentType);
  }

  createTemplateEditor(templateRef: TemplateRef<ZenEditorTemplateContext>): CellEditor {
    return new TemplateEditorBridge(this.pool, templateRef);
  }

  createComponentEditor(componentType: Type<any>): CellEditor {
    return new ComponentEditorBridge(this.pool, componentType);
  }

  getPoolStats(): TemplateBridgePoolStats {
    return this.pool.getStats();
  }

  destroyAll(): void {
    this.pool.destroyAll();
  }
}
