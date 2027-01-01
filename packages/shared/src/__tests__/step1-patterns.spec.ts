import {
  EventEmitter,
  Subject,
  StateMachine,
  BaseCoordinator,
  Factory,
  SingletonFactory,
  MediatedComponent,
  EventMediator,
  ObjectPool,
  KeyedObjectPool,
  resolveOperationMode,
  OperationModeManager,
} from '../patterns';

describe('patterns coverage & contracts', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('EventEmitter', () => {
    interface Events {
      msg: string;
      count: number;
    }

    it('supports on, once, off, emit, removeAllListeners, maxListeners, and handler isolation', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const emitter = new EventEmitter<Events>();

      emitter.setMaxListeners(1);
      expect(emitter.getMaxListeners()).toBe(1);
      expect(() => emitter.setMaxListeners(-1)).toThrow(RangeError);
      expect(() => emitter.setMaxListeners(1.5)).toThrow(RangeError);

      const seen: string[] = [];
      const unsub1 = emitter.on('msg', (d) => seen.push(`on1:${d}`));
      emitter.on('msg', () => {
        throw new Error('boom');
      });
      expect(warnSpy).toHaveBeenCalled();

      const unsubOnce = emitter.once('msg', (d) => seen.push(`once:${d}`));
      emitter.once('msg', () => {
        throw new Error('once-boom');
      });
      emitter.on('count', () => {});

      expect(emitter.listenerCount('msg')).toBe(4);
      expect(emitter.eventNames().sort()).toEqual(['count', 'msg']);

      emitter.emit('msg', 'hi');
      expect(seen).toEqual(['on1:hi', 'once:hi']);
      expect(errSpy).toHaveBeenCalledTimes(2);
      expect(emitter.listenerCount('msg')).toBe(2);

      unsubOnce();
      unsub1();
      emitter.off('msg', () => {});
      emitter.removeAllListeners('msg');
      expect(emitter.listenerCount('msg')).toBe(0);
      emitter.removeAllListeners();
      expect(emitter.eventNames()).toEqual([]);
    });
  });

  describe('Subject', () => {
    it('attaches, notifies with error isolation, detaches, and clears observers', () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      class TestSubject extends Subject<number> {
        count(): number {
          return this.getObserverCount();
        }
        reset(): void {
          this.clearObservers();
        }
      }
      const s = new TestSubject();
      const got: number[] = [];
      const obs1 = { update: (n: number) => got.push(n) };
      const obs2 = {
        update: () => {
          throw new Error('fail');
        },
      };
      s.attach(obs1);
      s.attach(obs2);
      expect(s.count()).toBe(2);
      s.notify(7);
      expect(got).toEqual([7]);
      expect(errSpy).toHaveBeenCalled();
      s.detach(obs2);
      expect(s.count()).toBe(1);
      s.reset();
      expect(s.count()).toBe(0);
    });
  });

  describe('StateMachine', () => {
    it('handles transitions, strict mode, listeners, removal, reset, and graphviz output', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const sm = new StateMachine<'idle' | 'run' | 'done', 'start' | 'finish'>('idle');

      sm.addTransition('idle', 'start', 'run');
      sm.addTransition('run', 'finish', 'done');
      expect(sm.is('idle')).toBe(true);
      expect(sm.can('start')).toBe(true);
      expect(sm.can('finish')).toBe(false);
      expect(sm.getAvailableTransitions()).toEqual(['start']);

      const log: string[] = [];
      const off = sm.onTransition((f, e, t) => log.push(`${f}:${e}:${t}`));
      sm.onTransition(() => {
        throw new Error('listener-fail');
      });

      expect(sm.transition('finish')).toBe(false);
      expect(warnSpy).toHaveBeenCalled();
      expect(sm.transition('start')).toBe(true);
      expect(sm.state).toBe('run');
      expect(log).toEqual(['idle:start:run']);
      expect(errSpy).toHaveBeenCalled();

      off();
      expect(sm.toGraphviz()).toContain('"idle" -> "run" [label="start"]');
      sm.removeTransition('run', 'finish');
      expect(sm.getAvailableTransitions()).toEqual([]);
      sm.reset();
      expect(sm.state).toBe('idle');

      const strict = new StateMachine<'a' | 'b', 'go'>('a', { strict: true });
      expect(() => strict.transition('go')).toThrow('Invalid transition');
    });
  });

  describe('BaseCoordinator', () => {
    it('manages init/cleanup lifecycle, duplicate calls, errors, and assertInitialized', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      class TestCoord extends BaseCoordinator {
        failInit = false;
        failCleanup = false;
        inits = 0;
        cleanups = 0;
        check(): void {
          this.assertInitialized();
        }
        protected onInitialize(): void {
          if (this.failInit) throw new Error('init-err');
          this.inits++;
        }
        protected onCleanup(): void {
          if (this.failCleanup) throw new Error('clean-err');
          this.cleanups++;
        }
      }

      const c = new TestCoord();
      expect(() => c.check()).toThrow('Not initialized');
      c.cleanup(); // no-op when uninitialized
      c.failInit = true;
      expect(() => c.initialize()).toThrow('init-err');
      expect(c.isInitialized).toBe(false);
      c.failInit = false;
      c.initialize();
      c.initialize();
      expect(c.inits).toBe(1);
      expect(warnSpy).toHaveBeenCalled();
      expect(() => c.check()).not.toThrow();

      c.failCleanup = true;
      expect(() => c.cleanup()).toThrow('clean-err');
      c.failCleanup = false;
      c.cleanup();
      expect(c.cleanups).toBe(1);
      expect(c.isInitialized).toBe(false);
      expect(errSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Factory & SingletonFactory', () => {
    it('registers, creates, overwrites, catches errors, unregisters, and clears', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      let seq = 0;
      const f = new Factory<{ id: number }>();
      expect(f.create('missing')).toBeUndefined();
      f.register('item', () => ({ id: ++seq }));
      f.register('item', () => ({ id: ++seq }));
      expect(f.has('item')).toBe(true);
      expect(f.keys()).toEqual(['item']);
      expect(f.size).toBe(1);
      expect(f.create('item')?.id).not.toBe(f.create('item')?.id);
      f.register('bad', () => {
        throw new Error('factory-fail');
      });
      expect(f.create('bad')).toBeUndefined();
      expect(f.unregister('item')).toBe(true);
      f.clear();
      expect(f.size).toBe(0);

      const sf = new SingletonFactory<{ id: number }>();
      expect(sf.create('none')).toBeUndefined();
      sf.register('s', () => ({ id: ++seq }));
      const a = sf.create('s');
      expect(sf.create('s')).toBe(a);
      sf.register('s', () => ({ id: ++seq }));
      expect(sf.create('s')).not.toBe(a);
      sf.register('bad', () => {
        throw new Error('singleton-fail');
      });
      expect(sf.create('bad')).toBeUndefined();
      expect(sf.has('s')).toBe(true);
      expect(sf.keys()).toContain('s');
      expect(sf.size).toBe(2);
      sf.clearInstances();
      expect(sf.unregister('s')).toBe(true);
      sf.clear();
      expect(sf.size).toBe(0);
      expect(warnSpy).toHaveBeenCalled();
      expect(errSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('EventMediator & MediatedComponent', () => {
    it('routes events across components with error isolation and cleanup', () => {
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      class Comp extends MediatedComponent {
        fire(ev: string, data?: unknown): void {
          this.notifyMediator(ev, data);
        }
      }
      const mediator = new EventMediator();
      const comp = new Comp();
      comp.setMediator(mediator);

      const got: unknown[] = [];
      const off = mediator.on('ev', (d) => got.push(d));
      mediator.on('ev', () => {
        throw new Error('med-err');
      });
      comp.fire('ev', 42);
      comp.fire('unhandled', 1);
      expect(got).toEqual([42]);
      expect(errSpy).toHaveBeenCalled();

      off();
      mediator.clearEvent('ev');
      mediator.on('other', () => got.push('other'));
      mediator.clear();
      comp.fire('other');
      expect(got).toEqual([42]);
    });
  });

  describe('ObjectPool & KeyedObjectPool', () => {
    it('handles acquire, release, maxSize destroy, releaseAll, invalid release, and keyed ops', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      let destroyed = 0;
      let created = 0;
      const pool = new ObjectPool(
        () => ({ id: ++created, val: 0 }),
        (o) => {
          o.val = 0;
        },
        { initialSize: 1, maxSize: 1 },
        () => {
          destroyed++;
        }
      );

      const a = pool.acquire();
      a.val = 10;
      const b = pool.acquire();
      pool.release({ id: 999, val: 0 });
      expect(warnSpy).toHaveBeenCalled();

      pool.release(a);
      expect(a.val).toBe(0);
      pool.release(b); // exceeds maxSize -> destroyed
      expect(destroyed).toBe(1);

      const c = pool.acquire();
      expect(pool.stats.active).toBe(1);
      pool.releaseAll();
      expect(pool.stats.active).toBe(0);
      pool.acquire();
      pool.clear();
      expect(pool.stats.total).toBe(0);
      expect(destroyed).toBeGreaterThanOrEqual(2);
      void c;

      const kpool = new KeyedObjectPool(
        () => ({ n: 0 }),
        (o) => {
          o.n = 0;
        },
        { maxSize: 5 }
      );
      const x = kpool.acquire('k1');
      expect(kpool.acquire('k1')).toBe(x);
      expect(kpool.has('k1')).toBe(true);
      expect(kpool.get('k1')).toBe(x);
      kpool.acquire('k2');
      kpool.releaseExcept(new Set(['k2']));
      expect(kpool.has('k1')).toBe(false);
      expect(kpool.has('k2')).toBe(true);
      kpool.release('missing');
      expect(kpool.stats.active).toBe(1);
      kpool.clear();
      expect(kpool.stats.total).toBe(0);
    });
  });

  describe('resolveOperationMode & OperationModeManager', () => {
    it('resolves frontend, backend, and auto modes and executes matching handler', async () => {
      expect(resolveOperationMode({})).toBe('frontend');
      expect(resolveOperationMode({ mode: 'backend' })).toBe('backend');
      expect(resolveOperationMode({ mode: 'auto' })).toBe('frontend');
      expect(resolveOperationMode({ mode: 'auto', callback: () => {} })).toBe('backend');
      expect(resolveOperationMode({ mode: 'auto', autoThreshold: 10 }, { rowCount: 20 })).toBe('backend');
      expect(resolveOperationMode({ mode: 'auto', autoThreshold: 10 }, { rowCount: 5 })).toBe('frontend');

      class Mgr extends OperationModeManager<() => void> {
        run(): Promise<string> {
          return this.executeOperation(
            () => 'front',
            () => 'back'
          );
        }
      }
      const front = new Mgr({ mode: 'frontend' });
      expect(front.getMode()).toBe('frontend');
      expect(front.isFrontendMode()).toBe(true);
      expect(front.isBackendMode()).toBe(false);
      expect(await front.run()).toBe('front');

      const back = new Mgr({ mode: 'backend' });
      expect(back.isBackendMode()).toBe(true);
      expect(await back.run()).toBe('back');
    });
  });
});
