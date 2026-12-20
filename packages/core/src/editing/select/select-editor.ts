import type { CellEditor, EditorParams } from '../cell-editor.interface';

/**
 * Select editor options
 */
export interface SelectEditorOptions {
  /**
   * Available options
   */
  options: Array<{ value: any; label: string }> | string[];

  /**
   * Allow empty selection
   * @default false
   */
  allowEmpty?: boolean;

  /**
   * Placeholder for empty selection
   */
  placeholder?: string;

  /**
   * Custom check run on commit against the selected value. Return `true` to
   * accept, or a string to reject with that message (e.g. require a non-empty
   * pick when `allowEmpty` is on). Parity with the text/number editors.
   */
  validator?: (value: any) => boolean | string;
}

/**
 * SelectEditor - Dropdown selection editor
 *
 * Provides a dropdown select for choosing from predefined options.
 *
 * @example
 * ```typescript
 * const editor = new SelectEditor();
 * editor.init(container, 'active', {
 *   cell: { row: 0, col: 0 },
 *   options: {
 *     options: ['active', 'inactive', 'pending'],
 *     allowEmpty: true,
 *     placeholder: 'Select status...',
 *   },
 * });
 * ```
 */
export class SelectEditor implements CellEditor<any> {
  private select: HTMLSelectElement | null = null;
  private options: SelectEditorOptions | null = null;
  private boundHandleKeyDown: (event: KeyboardEvent) => void;

  constructor() {
    this.boundHandleKeyDown = this.handleKeyDown.bind(this);
  }

  init(container: HTMLElement, value: any, params: EditorParams): void {
    this.options = params.options as SelectEditorOptions;

    if (!this.options?.options) {
      throw new Error('SelectEditor requires options array');
    }

    // Create select element
    this.select = document.createElement('select');
    this.select.className = 'zg-editor zg-select-editor';

    // Styling. Colors follow the active theme so the control and its option
    // list stay legible on dark themes.
    this.select.style.cssText = `
      width: 100%;
      height: 100%;
      border: 2px solid var(--zg-border-editing, #4caf50);
      padding: 0 8px;
      font-family: inherit;
      font-size: inherit;
      outline: none;
      box-sizing: border-box;
      background: var(--zg-bg-editing, #fff);
      color: var(--zg-text-primary, #1e293b);
    `;

    // Add empty option if allowed
    if (this.options.allowEmpty) {
      const emptyOption = document.createElement('option');
      emptyOption.value = '';
      emptyOption.textContent = this.options.placeholder || '(Empty)';
      this.select.appendChild(emptyOption);
    }

    // Add options
    const optionsArray = this.options.options;
    for (const option of optionsArray) {
      const optElement = document.createElement('option');

      if (typeof option === 'string') {
        optElement.value = option;
        optElement.textContent = option;
      } else {
        optElement.value = String(option.value);
        optElement.textContent = option.label;
      }

      this.select.appendChild(optElement);
    }

    // Set current value
    this.select.value = value != null ? String(value) : '';

    // Event handlers
    this.select.addEventListener('keydown', this.boundHandleKeyDown);

    if (params.onChange) {
      this.select.addEventListener('change', () => {
        params.onChange!(this.getValue());
      });
    }

    // Add to container
    container.appendChild(this.select);

    // Focus
    requestAnimationFrame(() => {
      this.focus();
    });
  }

  getValue(): any {
    const value = this.select?.value ?? '';

    if (value === '' && this.options?.allowEmpty) {
      return null;
    }

    // Try to match original option type
    const optionsArray = this.options?.options ?? [];
    for (const option of optionsArray) {
      if (typeof option === 'object') {
        if (String(option.value) === value) {
          return option.value;
        }
      }
    }

    return value;
  }

  focus(): void {
    this.select?.focus();
  }

  isValid(): boolean | { valid: boolean; message?: string } {
    // The value always comes from the dropdown, so it's structurally valid; only
    // a custom validator can reject it (e.g. forbid an empty selection).
    if (this.options?.validator) {
      const result = this.options.validator(this.getValue());
      if (result !== true) {
        return {
          valid: false,
          message: typeof result === 'string' ? result : 'Invalid value',
        };
      }
    }
    return true;
  }

  destroy(): void {
    if (this.select) {
      this.select.removeEventListener('keydown', this.boundHandleKeyDown);
      this.select.remove();
      this.select = null;
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    // Let Enter/Escape/Tab bubble to the EditorManager so it can
    // commit/cancel/navigate. Stopping propagation here would swallow them.
    if (event.key === 'Enter' || event.key === 'Escape' || event.key === 'Tab') {
      return;
    }

    // Stop other keys from reaching grid navigation.
    event.stopPropagation();
  }
}
