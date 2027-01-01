import { EventDelegator } from '../event-delegator';
import { EventMapper } from '../event-mapper';

describe('EventDelegator & EventMapper', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('dispatches bubbling events, updates/unregisters handlers, isolates errors, and destroys cleanly', () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const listeners = new Map<string, EventListener>();
    const container = {
      addEventListener: jest.fn((ev: string, fn: EventListener) => listeners.set(ev, fn)),
      removeEventListener: jest.fn((ev: string) => listeners.delete(ev)),
    } as unknown as HTMLElement;

    const delegator = new EventDelegator(container, { idAttribute: 'data-id' });
    const onClick = jest.fn();
    const onDblClick = jest.fn(() => {
      throw new Error('handler-fail');
    });
    delegator.registerElement('c1', { onClick });
    delegator.updateElement('c1', { onDblClick }, true);
    delegator.updateElement('c2', { onClick }, false);

    expect(delegator.isRegistered('c1')).toBe(true);
    expect(delegator.getRegisteredCount()).toBe(2);

    const child = {
      getAttribute: () => null,
      parentElement: { getAttribute: () => 'c1', parentElement: container },
    };
    listeners.get('click')!({ target: child } as unknown as Event);
    expect(onClick).toHaveBeenCalledTimes(1);

    listeners.get('dblclick')!({ target: child } as unknown as Event);
    expect(errSpy).toHaveBeenCalled();

    // Target without matching id
    const orphan = { getAttribute: () => null, parentElement: container };
    listeners.get('click')!({ target: orphan } as unknown as Event);
    expect(onClick).toHaveBeenCalledTimes(1);

    // Matching id without handler for that event
    listeners.get('focus')!({ target: child } as unknown as Event);

    delegator.unregisterElement('c1');
    expect(delegator.isRegistered('c1')).toBe(false);
    delegator.destroy();
    expect(listeners.size).toBe(0);

    expect(EventMapper.getDomEventName('onClick')).toBe('click');
    expect(EventMapper.shouldUseCapture('onFocus')).toBe(true);
    expect(EventMapper.shouldUseCapture('onClick')).toBe(false);
    expect(EventMapper.getEventConfig('onBlur')).toEqual({ domEvent: 'blur', useCapture: true });
  });

  it('returns all registered element IDs', () => {
    const fakeContainer = {
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as HTMLElement;
    const delegator = new EventDelegator(fakeContainer);
    delegator.registerElement('cell-0-0', { onClick: () => {} });
    delegator.registerElement('cell-0-1', { onClick: () => {} });
    expect(delegator.getAllRegisteredIds().sort()).toEqual(['cell-0-0', 'cell-0-1']);
    delegator.destroy();
    expect(delegator.getAllRegisteredIds()).toEqual([]);
  });
});
