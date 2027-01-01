import type { CellEditor, EditorParams, ValidationResult } from '../cell-editor.interface';

/**
 * Configuration options for LargeTextEditor
 */
export interface LargeTextEditorOptions {
  /** Placeholder text shown when the textarea is empty */
  placeholder?: string;
  /** Maximum number of characters allowed */
  maxLength?: number;
  /** Visible rows of the textarea (default: 5) */
  rows?: number;
  /** Visible columns of the textarea */
  cols?: number;
  /** Panel width in px (default: 320) */
  width?: number;
  /** Panel height in px (defaults to fit `rows`) */
  height?: number;
  /** Whether the field is required */
  required?: boolean;
  /** Show a live character counter ("n / max"); needs `maxLength` to show a max */
  showCharCount?: boolean;
  /** Custom CSS class for the textarea element */
  className?: string;
  /** Auto-focus on init (default: true) */
  autoFocus?: boolean;
  /** Select all text on focus (default: true) */
  selectAllOnFocus?: boolean;
  /** Custom validator function */
  validator?: (value: any) => boolean | string;
  /** Commit on blur (default: true) */
  stopOnBlur?: boolean;
}

type ResolvedOptions = Required<Omit<LargeTextEditorOptions, 'validator' | 'cols' | 'height'>> & {
  validator?: (value: any) => boolean | string;
  cols?: number;
  height?: number;
};

/**
 * LargeTextEditor - Multi-line popup textarea editor for cell editing
 *
 * The default single-line {@link TextEditor} clips long content and swallows
 * newlines. This editor opens a floating panel with a resizable `<textarea>`
 * over the cell so multi-paragraph values (notes, descriptions, addresses) are
 * comfortable to read and edit.
 *
 * Features:
 * - Multi-line editing — Enter inserts a newline (it does **not** commit)
 * - Commit with Tab, Ctrl/Cmd+Enter, or by clicking outside; Escape cancels
 * - Optional character counter + `maxLength`
 * - Required + custom validation
 * - Theme-aware (colors resolve through `--zg-*` CSS variables)
 *
 * @example
 * ```typescript
 * // Declarative: editor: 'largeText' + editorOptions
 * const column = {
 *   field: 'notes',
 *   header: 'Notes',
 *   editable: true,
 *   editor: 'largeText',
 *   editorOptions: { rows: 6, maxLength: 500, showCharCount: true },
 * };
 *
 * // Or an instance
 * const editor = new LargeTextEditor({ placeholder: 'Add a note…', rows: 8 });
 * ```
 */
export class LargeTextEditor implements CellEditor<any> {
  private options: ResolvedOptions;
  private panel: HTMLDivElement | null = null;
  private textarea: HTMLTextAreaElement | null = null;
  private counter: HTMLDivElement | null = null;
  private params: EditorParams | null = null;
  private isDestroyed = false;

  constructor(options: LargeTextEditorOptions = {}) {
    this.options = {
      placeholder: options.placeholder ?? '',
      maxLength: options.maxLength ?? 524288, // HTML default max
      rows: options.rows ?? 5,
      cols: options.cols,
      width: options.width ?? 320,
      height: options.height,
      required: options.required ?? false,
      showCharCount: options.showCharCount ?? false,
      className: options.className ?? 'zg-large-text-editor',
      autoFocus: options.autoFocus ?? true,
      selectAllOnFocus: options.selectAllOnFocus ?? true,
      validator: options.validator,
      stopOnBlur: options.stopOnBlur ?? true,
    };
  }

  init(container: HTMLElement, value: any, params: EditorParams): void {
    this.isDestroyed = false;
    this.params = params;

    // Merge declarative editorOptions (params.options) over the constructor
    // options, so `editor: 'largeText'` + `editorOptions` configures the editor
    // the same way the instance form does. Only defined keys override.
    this.applyDeclarativeOptions(params.options as LargeTextEditorOptions | undefined);

    container.innerHTML = '';

    // The panel floats over/below the cell. It is a child of the editor
    // container (which the manager sizes to the cell, keeps `overflow: visible`
    // and gives a high z-index), so click-outside + keydown handling and
    // teardown all continue to work through the manager.
    this.panel = this.createPanel();
    this.textarea = this.createTextarea(value, params);
    this.panel.appendChild(this.textarea);

    if (this.options.showCharCount) {
      this.counter = this.createCounter();
      this.panel.appendChild(this.counter);
      this.updateCounter();
    }

    container.appendChild(this.panel);

    // Keep the panel inside the viewport where the cell sits near an edge.
    requestAnimationFrame(() => this.reposition());

    if (this.options.autoFocus) {
      requestAnimationFrame(() => {
        this.focus();
        if (!this.textarea) return;
        if (params.initialSelection === 'end') {
          const len = this.textarea.value.length;
          this.textarea.setSelectionRange(len, len);
        } else if (this.options.selectAllOnFocus) {
          this.textarea.select();
        }
      });
    }
  }

  private applyDeclarativeOptions(declarative?: LargeTextEditorOptions): void {
    if (!declarative) return;
    for (const key of Object.keys(declarative) as (keyof LargeTextEditorOptions)[]) {
      const value = declarative[key];
      if (value !== undefined) {
        (this.options as Record<string, unknown>)[key] = value;
      }
    }
  }

  private createPanel(): HTMLDivElement {
    const panel = document.createElement('div');
    panel.className = `${this.options.className}-panel`;
    panel.style.cssText = [
      'position: absolute',
      'top: 0',
      'left: 0',
      `width: ${this.options.width}px`,
      'display: flex',
      'flex-direction: column',
      'gap: 4px',
      'padding: 6px',
      'box-sizing: border-box',
      'border: 2px solid var(--zg-border-editing, #4CAF50)',
      'border-radius: 4px',
      'background: var(--zg-bg-editing, #fff)',
      'box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18)',
    ].join(';');
    // Swallow clicks so they don't reach the grid behind the panel.
    panel.addEventListener('mousedown', (e) => e.stopPropagation());
    panel.addEventListener('click', (e) => e.stopPropagation());
    return panel;
  }

  private createTextarea(value: any, params: EditorParams): HTMLTextAreaElement {
    const textarea = document.createElement('textarea');
    textarea.className = this.options.className;
    textarea.value = this.formatValue(value);
    textarea.rows = this.options.rows;
    if (this.options.cols !== undefined) textarea.cols = this.options.cols;
    if (this.options.placeholder) textarea.placeholder = this.options.placeholder;
    if (this.options.maxLength !== 524288) textarea.maxLength = this.options.maxLength;
    if (this.options.required) textarea.required = true;

    textarea.setAttribute('role', 'textbox');
    textarea.setAttribute('aria-multiline', 'true');
    textarea.setAttribute(
      'aria-label',
      `Edit ${params.column?.header || params.column?.field || 'cell'}`
    );
    textarea.dataset['row'] = String(params.cell.row);
    textarea.dataset['col'] = String(params.cell.col);
    if (params.column?.field) textarea.dataset['field'] = params.column.field;

    textarea.style.cssText = [
      'width: 100%',
      this.options.height !== undefined
        ? `height: ${this.options.height}px`
        : 'min-height: 0',
      'resize: vertical',
      'border: none',
      'outline: none',
      'padding: 4px 6px',
      'font-size: 13px',
      'font-family: inherit',
      'line-height: 1.4',
      'background: transparent',
      'color: var(--zg-text-primary, #1e293b)',
      'box-sizing: border-box',
    ].join(';');

    this.attachEventListeners(textarea, params);
    return textarea;
  }

  private createCounter(): HTMLDivElement {
    const counter = document.createElement('div');
    counter.className = `${this.options.className}-counter`;
    counter.style.cssText = [
      'font-size: 11px',
      'text-align: right',
      'color: var(--zg-text-secondary, #64748b)',
      'user-select: none',
    ].join(';');
    return counter;
  }

  private updateCounter(): void {
    if (!this.counter || !this.textarea) return;
    const len = this.textarea.value.length;
    this.counter.textContent =
      this.options.maxLength !== 524288
        ? `${len} / ${this.options.maxLength}`
        : String(len);
  }

  private attachEventListeners(textarea: HTMLTextAreaElement, params: EditorParams): void {
    if (this.options.stopOnBlur) {
      textarea.addEventListener('blur', () => {
        if (params.stopEditingOnBlur === false) return;
        setTimeout(() => {
          if (!this.isDestroyed) this.handleCommit();
        }, 100);
      });
    }

    textarea.addEventListener('input', () => {
      this.updateCounter();
      params.onChange?.(this.getValue());
    });

    // Keydown lives on the textarea so plain Enter inserts a newline instead of
    // bubbling to the manager's container handler (which commits on Enter). We
    // stop propagation for Enter but do NOT preventDefault, so the newline is
    // inserted natively. Ctrl/Cmd+Enter commits; Escape/Tab bubble to the
    // manager (cancel / commit). This mirrors ag-grid's large-text behavior.
    textarea.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          e.stopPropagation();
          this.handleCommit();
          return;
        }
        // Plain / Shift+Enter → newline; keep it from reaching the manager.
        e.stopPropagation();
      }
    });
  }

  /**
   * Reposition the panel so it stays inside the grid's scroll viewport when the
   * edited cell sits near the right or bottom edge.
   */
  private reposition(): void {
    if (this.isDestroyed || !this.panel) return;
    const bounds =
      this.params?.scrollContainer?.getBoundingClientRect() ??
      ({ right: window.innerWidth, bottom: window.innerHeight } as DOMRect);
    const rect = this.panel.getBoundingClientRect();
    if (rect.right > bounds.right) {
      // Right-align the panel to the cell's right edge.
      this.panel.style.left = 'auto';
      this.panel.style.right = '0';
    }
    if (rect.bottom > bounds.bottom) {
      // Flip above the cell.
      this.panel.style.top = 'auto';
      this.panel.style.bottom = '0';
    }
  }

  private handleCommit(): void {
    if (this.isDestroyed || !this.params) return;
    const value = this.getValue();
    const validationResult = this.isValid();
    const isValid =
      typeof validationResult === 'boolean' ? validationResult : validationResult.valid;
    if (!isValid && typeof validationResult === 'object' && validationResult.message) {
      console.warn('LargeTextEditor: Validation failed:', validationResult.message);
    }
    this.params.onComplete?.(value, false);
  }

  private formatValue(value: any): string {
    if (value === null || value === undefined) return '';
    return String(value);
  }

  getValue(): any {
    if (!this.textarea) return '';
    return this.textarea.value;
  }

  isValid(): boolean | ValidationResult {
    const value = this.getValue();

    if (this.options.required && (value === null || value === undefined || value === '')) {
      return { valid: false, message: 'This field is required' };
    }

    if ((value === null || value === undefined || value === '') && !this.options.required) {
      return true;
    }

    if (this.options.validator) {
      const result = this.options.validator(value);
      if (typeof result === 'boolean') return result;
      return { valid: false, message: result };
    }

    return true;
  }

  focus(): void {
    this.textarea?.focus();
  }

  destroy(): void {
    this.isDestroyed = true;
    this.panel?.remove();
    this.panel = null;
    this.textarea = null;
    this.counter = null;
    this.params = null;
  }
}

/**
 * Factory function to create a LargeTextEditor
 *
 * @example
 * ```typescript
 * const editor = createLargeTextEditor({ rows: 8, maxLength: 500 });
 * ```
 */
export function createLargeTextEditor(options: LargeTextEditorOptions = {}): LargeTextEditor {
  return new LargeTextEditor(options);
}
