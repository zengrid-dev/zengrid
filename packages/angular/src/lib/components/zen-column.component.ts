import { ChangeDetectionStrategy, Component, TemplateRef, contentChild, input } from '@angular/core';
import type {
  CellEditor,
  CellOverflowConfig,
  CellRenderer,
  ColumnDef,
  HeaderRenderer,
} from '@zengrid/core';
import { ZenCellTemplateDirective } from '../directives/zen-cell-template.directive';
import { ZenEditorTemplateDirective } from '../directives/zen-editor-template.directive';
import { ZenHeaderTemplateDirective } from '../directives/zen-header-template.directive';
import type { TemplateBridgeService } from '../services/template-bridge.service';
import type { EditorInput, HeaderRendererInput, RendererInput } from '../types';
import {
  isCellEditorClass,
  isCellEditorInstance,
  isCellRendererInstance,
  isHeaderRendererInstance,
} from './zen-column-guards';

export interface HeaderRendererRegistration {
  name: string;
  renderer: HeaderRenderer;
}

@Component({
  selector: 'zen-column',
  standalone: true,
  template: `<ng-content></ng-content>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZenColumnComponent {
  readonly field = input.required<string>();
  readonly header = input.required<string>();
  readonly width = input<number | undefined>(undefined);
  readonly align = input<'left' | 'center' | 'right' | undefined>(undefined);
  readonly renderer = input<RendererInput | undefined>(undefined);
  readonly headerRenderer = input<HeaderRendererInput | undefined>(undefined);
  readonly sortable = input<boolean | undefined>(undefined);
  readonly editable = input<boolean | undefined>(undefined);
  readonly editor = input<EditorInput | undefined>(undefined);
  readonly editorOptions = input<any>(undefined);
  readonly editorPopup = input<boolean | undefined>(undefined);
  readonly editorPopupPosition = input<'over' | 'under' | undefined>(undefined);
  readonly filterable = input<boolean | undefined>(undefined);
  readonly resizable = input<boolean | undefined>(undefined);
  readonly reorderable = input<boolean | undefined>(undefined);
  readonly minWidth = input<number | undefined>(undefined);
  readonly maxWidth = input<number | undefined>(undefined);
  readonly overflow = input<CellOverflowConfig | undefined>(undefined);
  readonly autoHeight = input<boolean | undefined>(undefined);
  readonly sourceIndex = input<ColumnDef['sourceIndex']>(undefined);
  readonly valueGetter = input<ColumnDef['valueGetter']>(undefined);
  readonly id = input<string | undefined>(undefined);

  readonly cellTemplate = contentChild(ZenCellTemplateDirective);
  readonly editorTemplate = contentChild(ZenEditorTemplateDirective);
  readonly headerTemplate = contentChild(ZenHeaderTemplateDirective);

  private rendererCacheKey: unknown = undefined;
  private cachedRenderer: string | CellRenderer | undefined = undefined;
  private editorCacheKey: unknown = undefined;
  private cachedEditor: string | CellEditor | (new () => CellEditor) | undefined = undefined;
  private headerCacheKey: unknown = undefined;
  private cachedHeaderReg: HeaderRendererRegistration | undefined = undefined;

  getHeaderRendererRegistration(bridge: TemplateBridgeService): HeaderRendererRegistration | undefined {
    const hdrTpl = this.headerTemplate();
    const hdrInput = this.headerRenderer();
    const colKey = this.id() ?? this.field();
    const name = `zen-header-${colKey}`;

    if (hdrTpl) {
      if (this.headerCacheKey !== hdrTpl.templateRef || this.cachedHeaderReg?.name !== name) {
        this.headerCacheKey = hdrTpl.templateRef;
        this.cachedHeaderReg = { name, renderer: bridge.createHeaderTemplateRenderer(hdrTpl.templateRef) };
      }
      return this.cachedHeaderReg;
    }

    if (hdrInput !== undefined && typeof hdrInput !== 'string') {
      if (isHeaderRendererInstance(hdrInput)) {
        return { name, renderer: hdrInput };
      }
      if (this.headerCacheKey !== hdrInput || this.cachedHeaderReg?.name !== name) {
        this.headerCacheKey = hdrInput;
        this.cachedHeaderReg = {
          name,
          renderer:
            hdrInput instanceof TemplateRef
              ? bridge.createHeaderTemplateRenderer(hdrInput)
              : bridge.createHeaderComponentRenderer(hdrInput),
        };
      }
      return this.cachedHeaderReg;
    }

    return undefined;
  }

  toColumnDef(bridge: TemplateBridgeService): ColumnDef {
    const headerReg = this.getHeaderRendererRegistration(bridge);
    const hdrInput = this.headerRenderer();
    const def: ColumnDef = {
      field: this.field(),
      header: headerReg
        ? { text: this.header(), type: 'custom', renderer: headerReg.name }
        : typeof hdrInput === 'string'
          ? { text: this.header(), type: 'custom', renderer: hdrInput }
          : this.header(),
    };

    const assign = <K extends keyof ColumnDef>(key: K, val: ColumnDef[K] | undefined) => {
      if (val !== undefined) def[key] = val;
    };

    assign('id', this.id());
    assign('sourceIndex', this.sourceIndex());
    assign('valueGetter', this.valueGetter());
    assign('width', this.width());
    assign('align', this.align());
    assign('sortable', this.sortable());
    assign('editable', this.editable());
    assign('editorOptions', this.editorOptions());
    assign('editorPopup', this.editorPopup());
    assign('editorPopupPosition', this.editorPopupPosition());
    assign('filterable', this.filterable());
    assign('resizable', this.resizable());
    assign('reorderable', this.reorderable());
    assign('minWidth', this.minWidth());
    assign('maxWidth', this.maxWidth());
    assign('overflow', this.overflow());
    assign('autoHeight', this.autoHeight());

    const cellTpl = this.cellTemplate();
    const rendererInput = this.renderer();
    if (cellTpl) {
      def.renderer = this.memoizeRenderer(cellTpl.templateRef, () =>
        bridge.createTemplateRenderer(cellTpl.templateRef),
      );
    } else if (rendererInput !== undefined) {
      if (typeof rendererInput === 'string' || isCellRendererInstance(rendererInput)) {
        def.renderer = rendererInput;
      } else if (rendererInput instanceof TemplateRef) {
        def.renderer = this.memoizeRenderer(rendererInput, () =>
          bridge.createTemplateRenderer(rendererInput),
        );
      } else {
        def.renderer = this.memoizeRenderer(rendererInput, () =>
          bridge.createComponentRenderer(rendererInput),
        );
      }
    }

    const edTpl = this.editorTemplate();
    const editorInput = this.editor();
    if (edTpl) {
      def.editor = this.memoizeEditor(edTpl.templateRef, () =>
        bridge.createTemplateEditor(edTpl.templateRef),
      );
    } else if (editorInput !== undefined) {
      if (typeof editorInput === 'string' || isCellEditorInstance(editorInput)) {
        def.editor = editorInput;
      } else if (editorInput instanceof TemplateRef) {
        def.editor = this.memoizeEditor(editorInput, () =>
          bridge.createTemplateEditor(editorInput),
        );
      } else if (isCellEditorClass(editorInput)) {
        def.editor = editorInput;
      } else {
        def.editor = this.memoizeEditor(editorInput, () =>
          bridge.createComponentEditor(editorInput),
        );
      }
    }

    return def;
  }

  private memoizeRenderer(key: unknown, create: () => CellRenderer): string | CellRenderer {
    if (this.rendererCacheKey !== key || this.cachedRenderer === undefined) {
      this.rendererCacheKey = key;
      this.cachedRenderer = create();
    }
    return this.cachedRenderer;
  }

  private memoizeEditor(
    key: unknown,
    create: () => CellEditor,
  ): string | CellEditor | (new () => CellEditor) {
    if (this.editorCacheKey !== key || this.cachedEditor === undefined) {
      this.editorCacheKey = key;
      this.cachedEditor = create();
    }
    return this.cachedEditor;
  }
}
