import { createGridExtensions, type GridExtension, type Zengrid } from '../index';

it('rolls back an incomplete installation and can retry after failure', () => {
  const effects = createGridExtensions({} as Zengrid);
  const detach = jest.fn();
  const attach = () => ({ detach });
  expect(() =>
    effects.update([
      attach,
      () => {
        throw new Error('denied');
      },
    ])
  ).toThrow('denied');
  expect(detach).toHaveBeenCalledTimes(1);
  effects.update([attach]);
  effects.dispose();
  expect(detach).toHaveBeenCalledTimes(2);
});

it('completes cleanup even if one manager fails and releases each handle once', () => {
  const effects = createGridExtensions({} as Zengrid);
  const cleanup = jest.fn();
  const both = { detach: jest.fn(), destroy: jest.fn() };
  effects.update([
    () => cleanup,
    () => both,
    () => () => {
      throw new Error('cleanup');
    },
  ]);
  expect(effects.dispose).toThrow('cleanup');
  effects.dispose();
  expect(cleanup).toHaveBeenCalledTimes(1);
  expect(both.detach).toHaveBeenCalledTimes(1);
  expect(both.destroy).not.toHaveBeenCalled();
});

it('matches a reference lifecycle over 1000 seeded extension list changes', () => {
  const effects = createGridExtensions({} as Zengrid);
  const events: number[] = [];
  const expected: number[] = [];
  let seed = 7117;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 16;
  }
  const factories: GridExtension[] = [1, 2, 3, 4].map((id) => () => {
    events.push(id);
    const off = () => {
      events.push(-id);
    };
    if (id === 1) return { detach: off };
    if (id === 2) return { destroy: off };
    return off;
  });
  let active: number[] = [];
  for (let i = 0; i < 1000; i++) {
    const next = Array.from({ length: random() % 5 }, () => random() % 4);
    for (const id of active.slice().reverse()) {
      if (!next.includes(id)) expected.push(-id - 1);
    }
    active = active.filter((id) => next.includes(id));
    for (const id of next) {
      if (!active.includes(id)) {
        active.push(id);
        expected.push(id + 1);
      }
    }
    effects.update(next.map((id) => factories[id]));
  }
  effects.dispose();
  for (const id of active.reverse()) expected.push(-id - 1);
  expect(events).toEqual(expected);
});

it('accepts attachable managers directly and rolls back a partial attach', () => {
  const grid = {} as Zengrid;
  const effects = createGridExtensions(grid);
  const manager = { attach: jest.fn(), detach: jest.fn() };
  effects.update([manager]);
  expect(manager.attach).toHaveBeenCalledWith(grid);
  effects.dispose();
  manager.attach.mockImplementation(() => {
    throw new Error('setup');
  });
  expect(() => effects.update([manager])).toThrow('setup');
  expect(manager.detach).toHaveBeenCalledTimes(2);
});

it('keeps retained managers alive and deduplicates repeated references', () => {
  const effects = createGridExtensions({} as Zengrid);
  const first = { attach: jest.fn(), detach: jest.fn() };
  const second = { attach: jest.fn(), detach: jest.fn() };
  effects.update([first, first]);
  effects.update([second, first]);
  effects.update([first]);
  expect(first.attach).toHaveBeenCalledTimes(1);
  expect(first.detach).not.toHaveBeenCalled();
  expect(second.detach).toHaveBeenCalledTimes(1);
  effects.dispose();
  expect(first.detach).toHaveBeenCalledTimes(1);
});

it('rolls back only new registrations when an addition fails', () => {
  const effects = createGridExtensions({} as Zengrid);
  const retained = { attach: jest.fn(), detach: jest.fn() };
  effects.update([retained]);
  expect(() =>
    effects.update([
      retained,
      () => {
        throw new Error('license');
      },
    ])
  ).toThrow('license');
  expect(retained.detach).not.toHaveBeenCalled();
  effects.dispose();
});
