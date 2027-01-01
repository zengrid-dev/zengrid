/** @jest-environment node */
import { renderToString } from 'react-dom/server';
import { ZenGrid } from './ZenGrid';
import {
  useGridChanges,
  useGridDiff,
  useGridErrors,
  useGridProposals,
} from './hooks';

describe('SSR safety (node environment, no window/document)', () => {
  it('renders ZenGrid markup without touching window or emitting useLayoutEffect warnings', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const html = renderToString(
        <ZenGrid
          className="ssr-grid"
          style={{ height: 240 }}
          data={[['Alice', 10]]}
          columns={[
            { field: 'name', header: 'Name' },
            { field: 'score', header: 'Score' },
          ]}
        />
      );
      expect(html).toContain('ssr-grid');
      expect(html).toContain('height:240px');
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('renders reactive signal hooks safely with null grid during SSR', () => {
    function HookProbe() {
      const changes = useGridChanges(null);
      const proposals = useGridProposals(null);
      const errors = useGridErrors(null);
      const diff = useGridDiff(null);
      return (
        <div>
          {`${changes.length}:${proposals.length}:${errors.length}:${diff.totalCount}:${diff.isDirty}`}
        </div>
      );
    }

    const html = renderToString(<HookProbe />);
    expect(html).toContain('0:0:0:0:false');
  });
});
