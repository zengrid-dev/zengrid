import { ComponentRef, EmbeddedViewRef, TemplateRef, Type } from '@angular/core';
import type { CellEditor, EditorParams, ValidationResult } from '@zengrid/core';
import type { ZenEditorTemplateContext } from '../types';
import { TemplateBridgePool, appendNodes } from './template-bridge-pool';

const FOCUSABLE_SELECTOR = 'input,select,textarea';

function focusFirstFocusable(nodes: ReadonlyArray<any>): void {
  for (const node of nodes) {
    if (!node) continue;
    if (typeof node.matches === 'function' && node.matches(FOCUSABLE_SELECTOR)) {
      node.focus?.();
      return;
    }
    if (typeof node.querySelector === 'function') {
      const nested = node.querySelector(FOCUSABLE_SELECTOR) as HTMLElement | null;
      if (nested) {
        nested.focus?.();
        return;
      }
    }
  }
}

export class TemplateEditorBridge implements CellEditor {
  private viewRef: EmbeddedViewRef<ZenEditorTemplateContext> | null = null;
  private currentValue: any = null;
  private params: EditorParams | null = null;

  constructor(
    private readonly pool: TemplateBridgePool,
    private readonly templateRef: TemplateRef<ZenEditorTemplateContext>,
  ) {}

  init(container: HTMLElement, value: any, params: EditorParams): void {
    this.currentValue = value;
    this.params = params;

    const context: ZenEditorTemplateContext = {
      $implicit: value,
      value,
      cell: params.cell,
      column: params.column,
      row: params.rowData,
      onComplete: (v: any) => {
        this.currentValue = v;
        params.onComplete?.(v, false);
      },
      onCancel: () => {
        params.onComplete?.(this.currentValue, true);
      },
      onChange: (v: any) => {
        this.currentValue = v;
        params.onChange?.(v);
      },
    };

    this.viewRef = this.pool.acquireView(this.templateRef, context);
    appendNodes(container, this.viewRef.rootNodes);
  }

  getValue(): any {
    return this.currentValue;
  }

  focus(): void {
    if (!this.viewRef) return;
    focusFirstFocusable(this.viewRef.rootNodes);
  }

  isValid(): boolean | ValidationResult {
    const validator = this.params?.options?.['validate'];
    return typeof validator === 'function' ? validator(this.currentValue) : true;
  }

  onKeyDown(event: KeyboardEvent): boolean {
    const handler = this.params?.options?.['onKeyDown'];
    return typeof handler === 'function' ? Boolean(handler(event)) : false;
  }

  isPopup(): boolean {
    return Boolean(this.params?.options?.['isPopup']);
  }

  getPopupPosition(): 'over' | 'under' {
    return this.params?.options?.['popupPosition'] === 'under' ? 'under' : 'over';
  }

  isCancelBeforeStart(): boolean {
    const fn = this.params?.options?.['isCancelBeforeStart'];
    return typeof fn === 'function' ? Boolean(fn()) : false;
  }

  isCancelAfterEnd(): boolean {
    const fn = this.params?.options?.['isCancelAfterEnd'];
    return typeof fn === 'function' ? Boolean(fn()) : false;
  }

  destroy(): void {
    if (this.viewRef) {
      this.pool.releaseView(this.templateRef, this.viewRef);
      this.viewRef = null;
    }
    this.params = null;
  }
}

export class ComponentEditorBridge implements CellEditor {
  private componentRef: ComponentRef<any> | null = null;
  private currentValue: any = null;

  constructor(
    private readonly pool: TemplateBridgePool,
    private readonly componentType: Type<any>,
  ) {}

  init(container: HTMLElement, value: any, params: EditorParams): void {
    this.currentValue = value;
    this.componentRef = this.pool.acquireComponent(this.componentType, container);
    this.componentRef.setInput('value', value);
    this.componentRef.setInput('params', params);
    this.componentRef.setInput('onComplete', (v: any) => {
      this.currentValue = v;
      params.onComplete?.(v, false);
    });
    this.componentRef.setInput('onCancel', () => {
      params.onComplete?.(this.currentValue, true);
    });
    this.componentRef.setInput('onChange', (v: any) => {
      this.currentValue = v;
      params.onChange?.(v);
    });
    this.componentRef.changeDetectorRef.detectChanges();
  }

  getValue(): any {
    const inst = this.componentRef?.instance;
    if (typeof inst?.getValue === 'function') {
      return inst.getValue();
    }
    return this.currentValue;
  }

  focus(): void {
    const inst = this.componentRef?.instance;
    if (typeof inst?.focus === 'function') {
      inst.focus();
      return;
    }
    const rootNodes = (this.componentRef?.hostView as EmbeddedViewRef<any> | undefined)?.rootNodes;
    if (rootNodes) {
      focusFirstFocusable(rootNodes);
    }
  }

  isValid(): boolean | ValidationResult {
    const inst = this.componentRef?.instance;
    return typeof inst?.isValid === 'function' ? inst.isValid() : true;
  }

  onKeyDown(event: KeyboardEvent): boolean {
    const inst = this.componentRef?.instance;
    return typeof inst?.onKeyDown === 'function' ? Boolean(inst.onKeyDown(event)) : false;
  }

  isPopup(): boolean {
    const inst = this.componentRef?.instance;
    return typeof inst?.isPopup === 'function' ? Boolean(inst.isPopup()) : false;
  }

  getPopupPosition(): 'over' | 'under' {
    const inst = this.componentRef?.instance;
    return typeof inst?.getPopupPosition === 'function' ? inst.getPopupPosition() : 'over';
  }

  isCancelBeforeStart(): boolean {
    const inst = this.componentRef?.instance;
    return typeof inst?.isCancelBeforeStart === 'function'
      ? Boolean(inst.isCancelBeforeStart())
      : false;
  }

  isCancelAfterEnd(): boolean {
    const inst = this.componentRef?.instance;
    return typeof inst?.isCancelAfterEnd === 'function'
      ? Boolean(inst.isCancelAfterEnd())
      : false;
  }

  destroy(): void {
    if (this.componentRef) {
      this.pool.releaseComponent(this.componentType, this.componentRef);
      this.componentRef = null;
    }
  }
}
