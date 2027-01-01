import type { ColumnDef } from '../../types';
import type {
  FilterPopupCustomization,
  FilterPopupPart,
} from './filter-ui-types';

/**
 * Applies a {@link FilterPopupCustomization} to a single popup element part.
 */
export type PartApplier = <T extends HTMLElement>(part: FilterPopupPart, defaultElement: T) => T;

const identityApplier: PartApplier = <T extends HTMLElement>(
  _part: FilterPopupPart,
  defaultElement: T
): T => defaultElement;

/**
 * Apply scoped CSS custom property tokens to the popup root element.
 */
export function applyTokens(root: HTMLElement, tokens?: Record<string, string>): void {
  if (!tokens) return;
  for (const [name, value] of Object.entries(tokens)) {
    root.style.setProperty(name, value);
  }
}

function addClasses(element: HTMLElement, value: string | string[]): void {
  const entries = Array.isArray(value) ? value : [value];
  for (const entry of entries) {
    if (!entry) continue;
    for (const token of entry.split(/\s+/)) {
      if (token) element.classList.add(token);
    }
  }
}

/**
 * Build a part applier that composes `render` replacements and `parts`
 * class/style overrides over default popup elements.
 */
export function createPartApplier(
  customization: FilterPopupCustomization | undefined,
  target: { columnDef: ColumnDef; dataCol: number }
): PartApplier {
  if (!customization?.parts && !customization?.render) {
    return identityApplier;
  }

  return <T extends HTMLElement>(part: FilterPopupPart, defaultElement: T): T => {
    const renderer = customization.render?.[part];
    const replaced = renderer
      ? renderer({
          part,
          columnDef: target.columnDef,
          dataCol: target.dataCol,
          defaultElement,
        })
      : undefined;

    const element = (replaced ?? defaultElement) as T;
    const partStyle = customization.parts?.[part];
    if (partStyle?.class) {
      addClasses(element, partStyle.class);
    }
    if (partStyle?.style) {
      for (const [prop, val] of Object.entries(partStyle.style)) {
        element.style.setProperty(prop, val);
      }
    }
    return element;
  };
}
