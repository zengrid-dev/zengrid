import { filterIcon } from '../../filter-icon';
import { SortableHeaderRenderer } from './sortable-header-renderer';
import type { HeaderRenderParams } from '../header-renderer.interface';

/** Sortable header with a separate button for the column filter. */
export class FilterableHeaderRenderer extends SortableHeaderRenderer {
  private readonly triggers = new WeakMap<HTMLButtonElement, HeaderRenderParams>();

  override render(element: HTMLElement, params: HeaderRenderParams): void {
    super.render(element, params);
    element.classList.add('zg-header-filterable');
    element.classList.toggle('has-filter', !!params.hasFilter);
    this.renderFilterTrigger(element, params);
  }

  override update(element: HTMLElement, params: HeaderRenderParams): void {
    super.update(element, params);
    element.classList.toggle('has-filter', !!params.hasFilter);
    this.updateFilterTrigger(element, params);
  }

  protected renderFilterTrigger(element: HTMLElement, params: HeaderRenderParams): void {
    const content = element.querySelector('.zg-header-content');
    if (!content || !params.config.filterIndicator?.show) return;
    const button = document.createElement('button');
    button.className = 'zg-filter-trigger';
    button.type = 'button';
    button.addEventListener('click', this.openFilter);
    button.addEventListener('keydown', this.keepActivationOnButton);
    this.configureButton(button, params);
    content.append(button);
  }

  protected updateFilterTrigger(element: HTMLElement, params: HeaderRenderParams): void {
    const button = element.querySelector<HTMLButtonElement>('.zg-filter-trigger');
    if (!button) return this.renderFilterTrigger(element, params);
    if (!params.config.filterIndicator?.show) return this.removeTrigger(button);
    this.configureButton(button, params);
  }

  private configureButton(button: HTMLButtonElement, params: HeaderRenderParams): void {
    const active = !!params.hasFilter;
    const column = params.config.text || params.column.field || `column ${params.columnIndex + 1}`;
    const label = `Filter ${column}${active ? ' (active)' : ''}`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.classList.toggle('is-active', active);
    const icon = params.config.filterIndicator?.icon;
    if (icon) button.textContent = icon;
    else if (!button.firstElementChild) button.replaceChildren(filterIcon('funnel'));
    this.triggers.set(button, params);
  }

  private readonly openFilter = (event: MouseEvent): void => {
    event.stopPropagation();
    const anchorElement = event.currentTarget as HTMLButtonElement;
    const params = this.triggers.get(anchorElement);
    if (!params?.emit) return;
    params.emit('header:filter:click', {
      columnIndex: params.columnIndex,
      column: params.column,
      hasActiveFilter: !!params.hasFilter,
      dropdownType: params.config.filterIndicator?.dropdownType || 'text',
      anchorElement,
    });
  };

  private readonly keepActivationOnButton = (event: KeyboardEvent): void => {
    // Let the button produce its native click, without invoking keyboard sort.
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      event.stopPropagation();
    }
  };

  override getHeaderClass(params: HeaderRenderParams): string | undefined {
    const classes = super.getHeaderClass?.(params);
    if (!params.hasFilter) return classes;
    return classes ? classes + ' has-filter' : 'has-filter';
  }

  private removeTrigger(button: HTMLButtonElement): void {
    button.removeEventListener('click', this.openFilter);
    button.removeEventListener('keydown', this.keepActivationOnButton);
    this.triggers.delete(button);
    button.remove();
  }

  override destroy(element: HTMLElement): void {
    const button = element.querySelector<HTMLButtonElement>('.zg-filter-trigger');
    if (button) this.removeTrigger(button);
    super.destroy(element);
  }
}
