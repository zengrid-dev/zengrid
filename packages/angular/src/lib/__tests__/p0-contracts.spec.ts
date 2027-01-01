import {
  Component,
  DestroyRef,
  Injector,
  Input,
  TemplateRef,
  ViewChild,
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  InjectionToken,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { GridPlugin, GridStore, GridApiInterface, GridPluginSetupContext } from '@zengrid/core';
import { TemplateBridgeService } from '../services/template-bridge.service';
import { AngularPluginWrapper, createAngularPlugin } from '../plugins/angular-plugin-wrapper';
import { bridgeStoreSignal } from '../utils/signal-bridge';
import type { ZenCellTemplateContext, ZenEditorTemplateContext } from '../types';

const TEST_TOKEN = new InjectionToken<string>('TEST_TOKEN');

@Component({
  standalone: true,
  template: `<span class="cell-comp">{{ params?.value }}</span>`,
})
class TestCellComponent {
  @Input() params: any;
}

@Component({
  standalone: true,
  template: `
    <ng-template #cellTpl let-value><b class="tpl-val">{{ value }}</b></ng-template>
    <ng-template #editorTpl let-value><input class="root-input" [value]="value" /></ng-template>
  `,
})
class TemplateHostComponent {
  @ViewChild('cellTpl', { static: true }) cellTpl!: TemplateRef<ZenCellTemplateContext>;
  @ViewChild('editorTpl', { static: true }) editorTpl!: TemplateRef<ZenEditorTemplateContext>;
}

function createFakeStore(initial: Record<string, unknown>, phaseThrowsKeys: Set<string> = new Set()) {
  const values = new Map<string, unknown>(Object.entries(initial));
  const effects = new Map<string, { fn: () => void | (() => void); owner: string }>();
  const disposedOwners: string[] = [];

  const store = {
    extend(key: string, val: unknown) {
      values.set(key, val);
    },
    computed() {},
    effect(name: string, fn: () => void | (() => void), owner: string) {
      if (effects.has(name)) {
        throw new Error(`Effect "${name}" already registered`);
      }
      effects.set(name, { fn, owner });
      fn();
    },
    get(key: string) {
      if (phaseThrowsKeys.has(key)) {
        throw new Error(`Phase violation reading "${key}"`);
      }
      return values.get(key);
    },
    getUnphased(key: string) {
      return values.get(key);
    },
    set(key: string, val: unknown) {
      values.set(key, val);
      for (const eff of effects.values()) {
        eff.fn();
      }
    },
    getRow() {
      return undefined;
    },
    action() {},
    exec() {},
    hasAction() {
      return false;
    },
    asyncComputed() {},
    addDisposable() {},
    disposePlugin(owner: string) {
      disposedOwners.push(owner);
      for (const [name, eff] of Array.from(effects.entries())) {
        if (eff.owner === owner) {
          effects.delete(name);
        }
      }
    },
    disposeAll() {
      effects.clear();
    },
    debugGraph() {
      return {};
    },
  } as unknown as GridStore;

  return { store, effects, disposedOwners };
}

describe('Angular P0 contracts', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  it('TemplateBridgeService is NOT providedIn root (component-scoped)', () => {
    expect(() => TestBed.inject(TemplateBridgeService)).toThrow();
  });

  it('TemplateRendererBridge & ComponentRendererBridge set cacheable = false', () => {
    const parentEnv = TestBed.inject(EnvironmentInjector);
    const childEnv = createEnvironmentInjector([TemplateBridgeService], parentEnv);
    const bridge = childEnv.get(TemplateBridgeService);

    const fixture = TestBed.createComponent(TemplateHostComponent);
    const tplRenderer = bridge.createTemplateRenderer(fixture.componentInstance.cellTpl);
    const compRenderer = bridge.createComponentRenderer(TestCellComponent);

    expect(tplRenderer.cacheable).toBe(false);
    expect(compRenderer.cacheable).toBe(false);

    bridge.destroyAll();
    childEnv.destroy();
  });

  it('TemplateBridgeService detaches idle views from ApplicationRef and destroys overflow >100', () => {
    const appRef = TestBed.inject(ApplicationRef);
    const parentEnv = TestBed.inject(EnvironmentInjector);
    const childEnv = createEnvironmentInjector([TemplateBridgeService], parentEnv);
    const bridge = childEnv.get(TemplateBridgeService);

    const fixture = TestBed.createComponent(TemplateHostComponent);
    const tpl = fixture.componentInstance.cellTpl;
    const renderer = bridge.createTemplateRenderer(tpl);

    const baseViews = appRef.viewCount;
    const el = document.createElement('div');
    renderer.render(el, {
      cell: { row: 0, col: 0 },
      position: { x: 0, y: 0, width: 100, height: 30 },
      value: 'hello',
      column: { field: 'a', header: 'A' },
      rowData: { a: 'hello' },
      isSelected: false,
      isActive: false,
      isEditing: false,
    });
    expect(el.textContent).toContain('hello');
    expect(appRef.viewCount).toBe(baseViews + 1);

    renderer.destroy(el);
    expect(appRef.viewCount).toBe(baseViews);

    // Overflow beyond MAX_POOL_SIZE (100)
    const cells: HTMLElement[] = [];
    for (let i = 0; i < 105; i++) {
      const c = document.createElement('div');
      cells.push(c);
      renderer.render(c, {
        cell: { row: i, col: 0 },
        position: { x: 0, y: 0, width: 100, height: 30 },
        value: `v${i}`,
        column: { field: 'a', header: 'A' },
        rowData: { a: `v${i}` },
        isSelected: false,
        isActive: false,
        isEditing: false,
      });
    }
    expect(appRef.viewCount).toBe(baseViews + 105);

    for (const c of cells) {
      renderer.destroy(c);
    }
    expect(appRef.viewCount).toBe(baseViews);

    bridge.destroyAll();
    childEnv.destroy();
  });

  it('ComponentRendererBridge appends component root node inside target cell without wiping sibling nodes', () => {
    const parentEnv = TestBed.inject(EnvironmentInjector);
    const childEnv = createEnvironmentInjector([TemplateBridgeService], parentEnv);
    const bridge = childEnv.get(TemplateBridgeService);
    const renderer = bridge.createComponentRenderer(TestCellComponent);

    const cell = document.createElement('div');
    const sibling = document.createElement('span');
    sibling.className = 'keep-me';
    cell.appendChild(sibling);

    renderer.render(cell, {
      cell: { row: 0, col: 0 },
      position: { x: 0, y: 0, width: 100, height: 30 },
      value: 'abc',
      column: { field: 'a', header: 'A' },
      rowData: { a: 'abc' },
      isSelected: false,
      isActive: false,
      isEditing: false,
    });

    expect(cell.querySelector('.keep-me')).not.toBeNull();
    expect(cell.querySelector('.cell-comp')?.textContent).toBe('abc');

    bridge.destroyAll();
    childEnv.destroy();
  });

  it('TemplateEditorBridge.focus() focuses a root-level input node', () => {
    const parentEnv = TestBed.inject(EnvironmentInjector);
    const childEnv = createEnvironmentInjector([TemplateBridgeService], parentEnv);
    const bridge = childEnv.get(TemplateBridgeService);

    const fixture = TestBed.createComponent(TemplateHostComponent);
    const editor = bridge.createTemplateEditor(fixture.componentInstance.editorTpl);
    const container = document.createElement('div');
    document.body.appendChild(container);

    editor.init(container, 'initVal', { cell: { row: 0, col: 0 } });
    editor.focus();

    const inputEl = container.querySelector('input.root-input');
    expect(inputEl).not.toBeNull();
    expect(document.activeElement).toBe(inputEl);

    editor.destroy();
    container.remove();
    bridge.destroyAll();
    childEnv.destroy();
  });

  it('AngularPluginWrapper invokes factory once inside injection context and forwards dispose()', () => {
    const injector = Injector.create({
      providers: [{ provide: TEST_TOKEN, useValue: 'injected-ok' }],
    });

    let calls = 0;
    let disposed = 0;
    let tokenValue = '';

    const wrapper = createAngularPlugin(injector, () => {
      calls++;
      tokenValue = inject(TEST_TOKEN);
      const plugin: GridPlugin = {
        name: 'test-ng-plugin',
        phase: 5,
        setup() {},
        dispose() {
          disposed++;
        },
      };
      return plugin;
    });

    expect(wrapper).toBeInstanceOf(AngularPluginWrapper);
    expect(calls).toBe(1);
    expect(tokenValue).toBe('injected-ok');

    const { store } = createFakeStore({});
    wrapper.setup(store, {} as GridApiInterface, {} as GridPluginSetupContext);
    expect(calls).toBe(1);

    wrapper.dispose?.();
    expect(disposed).toBe(1);
  });

  it('signal-bridge is phase-safe, allows duplicate keys, and cleans up via DestroyRef', () => {
    const { store, effects, disposedOwners } = createFakeStore(
      { 'rows.count': 10 },
      new Set(['rows.count']),
    );

    const destroyCallbacks: Array<() => void> = [];
    const fakeDestroyRef = {
      onDestroy(cb: () => void) {
        destroyCallbacks.push(cb);
        return () => {};
      },
      destroyed: false,
    } as DestroyRef;

    const sig1 = (bridgeStoreSignal as any)(store, 'rows.count', { destroyRef: fakeDestroyRef });
    const sig2 = (bridgeStoreSignal as any)(store, 'rows.count', { destroyRef: fakeDestroyRef });

    expect(sig1()).toBe(10);
    expect(sig2()).toBe(10);
    expect(effects.size).toBe(2);

    store.set('rows.count', 42);
    expect(sig1()).toBe(42);
    expect(sig2()).toBe(42);

    // Destroy first bridge only
    destroyCallbacks[0]();
    expect(disposedOwners.length).toBe(1);
    expect(effects.size).toBe(1);

    store.set('rows.count', 99);
    expect(sig1()).toBe(42);
    expect(sig2()).toBe(99);

    destroyCallbacks[1]();
    expect(effects.size).toBe(0);
  });
});
