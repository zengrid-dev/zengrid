import {
  Component,
  TemplateRef,
  ViewChild,
  provideZonelessChangeDetection,
  runInInjectionContext,
  Injector,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { CellEditor, EditorParams } from '@zengrid/core';
import { ZenGridComponent } from '../components/zen-grid.component';
import { ZenColumnComponent } from '../components/zen-column.component';
import { ZenGridValueAccessorDirective } from '../directives/zen-grid-value-accessor.directive';
import { TemplateBridgeService } from '../services/template-bridge.service';
import { EVENT_MAP, HIGH_FREQUENCY_EVENTS } from '../utils/event-map';
import { diffOptionSnapshot, seedOptionSnapshot } from '../components/zen-grid-options';
import { ZenGridSignalController } from '../components/zen-grid-signals';
import type { ZenHeaderTemplateContext } from '../types';

class CustomEditorClass implements CellEditor {
  init(_container: HTMLElement, _value: any, _params: EditorParams): void {}
  getValue(): any {
    return 'x';
  }
  focus(): void {}
  destroy(): void {}
}

@Component({
  standalone: true,
  template: `<ng-template #hdrTpl let-col><strong class="hdr">{{ col.field }}</strong></ng-template>`,
})
class HeaderTplHostComponent {
  @ViewChild('hdrTpl', { static: true }) hdrTpl!: TemplateRef<ZenHeaderTemplateContext>;
}

@Component({
  standalone: true,
  imports: [ZenGridComponent],
  template: `
    <zen-grid></zen-grid>
    <zen-grid></zen-grid>
  `,
})
class MultiGridHostComponent {}

describe('Angular P1 contracts', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  it('EVENT_MAP includes row-edit events and HIGH_FREQUENCY_EVENTS lists hot events', () => {
    expect(EVENT_MAP['edit:rowStart']).toBe('editRowStart');
    expect(EVENT_MAP['edit:rowCommit']).toBe('editRowCommit');
    expect(EVENT_MAP['edit:rowCancel']).toBe('editRowCancel');
    expect(HIGH_FREQUENCY_EVENTS.has('scroll')).toBe(true);
    expect(HIGH_FREQUENCY_EVENTS.has('column:drag')).toBe(true);
    expect(HIGH_FREQUENCY_EVENTS.has('header:hover')).toBe(true);
    expect(HIGH_FREQUENCY_EVENTS.has('key:down')).toBe(true);
  });

  it('diffOptionSnapshot detects explicit resets to undefined', () => {
    const prev: Record<string, unknown> = {};
    seedOptionSnapshot(prev, [['headerHeight', 40], ['enableSelection', true]]);

    const res = diffOptionSnapshot(prev, [['headerHeight', undefined], ['enableSelection', true]]);
    expect(res.hasChanges).toBe(true);
    expect(res.changed).toEqual({ headerHeight: undefined });
    expect('enableSelection' in res.changed).toBe(false);
  });

  it('ZenGridComponent isolates TemplateBridgeService per grid instance and defaults currentPage to 0', () => {
    const fixture = TestBed.createComponent(MultiGridHostComponent);
    fixture.detectChanges();

    const deA = fixture.debugElement.children[0];
    const deB = fixture.debugElement.children[1];
    const bridgeA = deA.injector.get(TemplateBridgeService);
    const bridgeB = deB.injector.get(TemplateBridgeService);
    expect(bridgeA).not.toBe(bridgeB);

    const gridA = deA.componentInstance as ZenGridComponent;
    expect(gridA.currentPage()).toBe(0);
    expect(gridA.dataStatus()).toBe('idle');
    expect(gridA.pendingCount()).toBe(0);
    expect(gridA.conflictCount()).toBe(0);
    expect(gridA.editingApi).toBeNull();
    expect(gridA.selectionApi).toBeNull();
    expect(gridA.undoRedoApi).toBeNull();
    expect(gridA.rowsApi).toBeNull();
    expect(gridA.signals).toBeNull();
    expect(gridA.changes).toBeNull();
  });

  it('ZenColumnComponent memoizes bridge instances and wires TemplateRef headerRenderer', () => {
    const host = TestBed.createComponent(HeaderTplHostComponent);
    host.detectChanges();
    const gridFixture = TestBed.createComponent(ZenGridComponent);
    const bridge = gridFixture.debugElement.injector.get(TemplateBridgeService);

    const colFixture = TestBed.createComponent(ZenColumnComponent);
    const col = colFixture.componentInstance;
    Object.defineProperty(col, 'field', { value: () => 'name' });
    Object.defineProperty(col, 'header', { value: () => 'Name' });
    Object.defineProperty(col, 'renderer', { value: () => host.componentInstance.hdrTpl });
    Object.defineProperty(col, 'headerRenderer', { value: () => host.componentInstance.hdrTpl });

    const def1 = col.toColumnDef(bridge);
    const def2 = col.toColumnDef(bridge);

    expect(def1.renderer).toBe(def2.renderer);
    expect(typeof def1.header).toBe('object');
    expect((def1.header as any).type).toBe('custom');
    expect((def1.header as any).renderer).toBe('zen-header-name');

    const reg1 = col.getHeaderRendererRegistration(bridge);
    const reg2 = col.getHeaderRendererRegistration(bridge);
    expect(reg1?.name).toBe('zen-header-name');
    expect(reg1?.renderer).toBe(reg2?.renderer);
  });

  it('ZenColumnComponent distinguishes CellEditor class from Angular component', () => {
    const colFixture = TestBed.createComponent(ZenColumnComponent);
    const col = colFixture.componentInstance;
    Object.defineProperty(col, 'field', { value: () => 'a' });
    Object.defineProperty(col, 'header', { value: () => 'A' });
    Object.defineProperty(col, 'editor', { value: () => CustomEditorClass });

    const def = col.toColumnDef({} as TemplateBridgeService);
    expect(def.editor).toBe(CustomEditorClass);
  });

  it('ZenGridSignalController updates reactive signals on grid events', () => {
    const ctrl = new ZenGridSignalController();
    ctrl.onGridEvent('loading:start', {}, null);
    expect(ctrl.dataStatus()).toBe('loading');
    ctrl.onGridEvent('edit:rowStart', { row: 1, cols: [0] }, null);
    expect(ctrl.isEditing()).toBe(true);
    ctrl.onGridEvent('edit:rowCommit', { row: 1, changes: [] }, null);
    expect(ctrl.isEditing()).toBe(false);
    ctrl.onGridEvent('undo-redo:change', { canUndo: true, canRedo: false }, null);
    expect(ctrl.canUndo()).toBe(true);
    expect(ctrl.canRedo()).toBe(false);
    ctrl.onGridEvent('filter:afterFilter', { rowsVisible: 12, rowsHidden: 8 }, null);
    expect(ctrl.displayedRowCount()).toBe(12);
    ctrl.onGridEvent('error', { message: 'boom' }, null);
    expect(ctrl.dataStatus()).toBe('error');
  });

  it('ZenGridValueAccessorDirective handles null writeValue, skips programmatic onTouched, and tracks disabled state', () => {
    const gridFixture = TestBed.createComponent(ZenGridComponent);
    const grid = gridFixture.componentInstance;
    const destroyRef = gridFixture.componentRef.injector;

    let touched = false;
    let lastValue: any[][] | undefined;
    const injector = Injector.create({
      providers: [{ provide: ZenGridComponent, useValue: grid }],
      parent: destroyRef,
    });

    const directive = runInInjectionContext(injector, () => new ZenGridValueAccessorDirective());
    directive.registerOnChange(v => (lastValue = v));
    directive.registerOnTouched(() => (touched = true));

    directive.writeValue(null);
    expect(grid.data()).toEqual([]);

    grid.data.set([['a']]);
    grid.dataChange.emit({ changes: [] });
    expect(lastValue).toEqual([['a']]);
    expect(touched).toBe(false);

    directive.setDisabledState(true);
    expect(directive.isDisabled).toBe(true);
    grid.data.set([['b']]);
    grid.editCommit.emit({ cell: { row: 0, col: 0 }, oldValue: 'a', newValue: 'b' });
    expect(lastValue).toEqual([['a']]);
    expect(touched).toBe(false);

    directive.markTouched();
    expect(touched).toBe(true);
  });
});
