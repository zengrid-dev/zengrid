import { Directive, NgZone, effect, inject, untracked } from '@angular/core';
import type { CellRange, FilterModel, SortState, Zengrid } from '@zengrid/core';
import { ZenGridInputsDirective } from './zen-grid-inputs';
import { applySelectionRanges } from './zen-grid-lifecycle';

@Directive()
export abstract class ZenGridModelsDirective extends ZenGridInputsDirective {
  protected readonly ngZone = inject(NgZone);
  protected gridReady = false;
  protected pendingSelectionSync: CellRange[] | null = null;
  protected pendingSortSync: SortState[] | null = null;
  protected pendingFilterSync: FilterModel[] | null = null;

  // Input effects first run before afterNextRender has constructed the grid.
  // Seed the view once, in pipeline order, before extensions read it. Empty
  // defaults must not clear state loaded by plugins or trigger extra requests.
  protected applyInitialModels(grid: Zengrid, replacing = false): void {
    // Inputs emitted by the old grid are not defaults for a different dataset.
    if (replacing) {
      const count = grid.rows.getSourceRowCount();
      const cols = this.getResolvedColCount();
      const ranges = this.selection().filter(
        (r) => r.startRow < count && r.endRow < count && r.startCol < cols && r.endCol < cols
      );
      if (ranges.length !== this.selection().length) this.selection.set(ranges);
    }
    const sort = this.sortState();
    const filters = this.filterState();
    const page = this.currentPage();
    const ranges = this.selection();
    if (sort.length) grid.sort.setState(sort);
    if (filters.length) grid.filter.setState(filters);
    if (page !== 0 && page !== grid.pagination.getCurrentPage()) grid.pagination.goTo(page);
    if (ranges.length) applySelectionRanges(grid, ranges);
  }

  // Angular 18 forbids writes inside effects. Emitted grid events update model signals.
  protected runGridEffect(run: () => void): void {
    untracked(() => this.ngZone.runOutsideAngular(run));
  }

  protected registerModelEffects(): void {
    effect(() => {
      const ranges = this.selection();
      if (!this.gridReady || !this.grid) return;
      if (this.pendingSelectionSync === ranges) {
        this.pendingSelectionSync = null;
        return;
      }
      this.runGridEffect(() => applySelectionRanges(this.grid!, ranges));
    });
    effect(() => {
      const sortState = this.sortState();
      if (!this.gridReady) return;
      if (this.pendingSortSync === sortState) {
        this.pendingSortSync = null;
        return;
      }
      this.runGridEffect(() => this.grid?.sort.setState(sortState));
    });
    effect(() => {
      const filterState = this.filterState();
      if (!this.gridReady) return;
      if (this.pendingFilterSync === filterState) {
        this.pendingFilterSync = null;
        return;
      }
      this.runGridEffect(() => this.grid?.filter.setState(filterState));
    });
    effect(() => {
      const page = this.currentPage();
      if (!this.gridReady || !this.grid) return;
      if (this.grid.pagination.getCurrentPage() !== page) {
        this.runGridEffect(() => this.grid?.pagination.goTo(page));
      }
    });
  }
}
