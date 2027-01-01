import { layoutViewportTop } from '../dom/viewport-insets';
import type { FilterExpression } from '../../types';
import type { ColumnLabelResolver, FilterChipActions } from './filter-ui-types';
import { filterIcon } from '../../rendering/filter-icon';
import { buildChipDescriptors } from './filter-chip-descriptors';

export class FilterChipBar {
  private chipBar: HTMLElement | null = null;
  private observer?: ResizeObserver;

  constructor(
    private readonly container: HTMLElement,
    private readonly getFilterExpression: () => FilterExpression | null,
    private readonly labels: ColumnLabelResolver,
    private readonly actions: FilterChipActions
  ) {}

  render(): void {
    const chipBar = this.ensureChipBar();
    const chips = buildChipDescriptors(this.getFilterExpression(), this.labels, this.actions);
    chipBar.replaceChildren();

    if (chips.length === 0) {
      this.observer?.disconnect();
      chipBar.style.display = 'none';
      this.updateLayout();
      return;
    }

    chipBar.style.display = '';
    chipBar.appendChild(createTextElement('span', 'zg-filter-chip-bar__title', 'Filters'));

    const chipList = document.createElement('div');
    chipList.className = 'zg-filter-chip-bar__list';
    for (const chip of chips) {
      chipList.appendChild(this.createChipElement(chip.label, chip.remove));
    }
    chipBar.appendChild(chipList);

    const clearAllButton = document.createElement('button');
    clearAllButton.type = 'button';
    clearAllButton.className = 'zg-filter-chip-bar__clear';
    clearAllButton.textContent = 'Clear all';
    clearAllButton.addEventListener('click', () => this.actions.clearAllFilters());
    chipBar.appendChild(clearAllButton);

    // A width or font change can wrap chips without a filter:change event.
    if (typeof ResizeObserver !== 'undefined') {
      this.observer ??= new ResizeObserver(() => this.updateLayout());
      this.observer.observe(chipBar);
    }

    this.updateLayout();
  }

  destroy(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    const host = this.chipBar?.parentElement;
    this.chipBar?.remove();
    this.chipBar = null;
    if (host) layoutViewportTop(host);
  }

  private ensureChipBar(): HTMLElement {
    const host =
      (this.container.querySelector('.zg-viewport') as HTMLElement | null) ?? this.container;
    if (this.chipBar?.parentElement === host) return this.chipBar;
    this.observer?.disconnect();
    this.chipBar?.remove();
    const chipBar = document.createElement('div');
    chipBar.setAttribute('role', 'group');
    chipBar.setAttribute('aria-label', 'Active filters');
    chipBar.className = 'zg-filter-chip-bar';
    chipBar.style.display = 'none';
    host.appendChild(chipBar);
    this.chipBar = chipBar;
    return chipBar;
  }

  private createChipElement(label: string, remove: () => void): HTMLElement {
    const chip = document.createElement('div');
    chip.className = 'zg-filter-chip';
    chip.title = label;
    chip.appendChild(createTextElement('span', 'zg-filter-chip__label', label));

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'zg-filter-chip__remove';
    removeButton.setAttribute('aria-label', `Remove filter ${label}`);
    removeButton.append(filterIcon('remove'));
    removeButton.addEventListener('click', remove);
    chip.appendChild(removeButton);
    return chip;
  }

  private updateLayout(): void {
    const host = this.chipBar?.parentElement;
    if (host) layoutViewportTop(host);
  }
}

function createTextElement(tag: 'span', className: string, text: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}
