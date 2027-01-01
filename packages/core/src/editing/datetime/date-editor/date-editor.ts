/**
 * DateEditor - Date input editor for cell editing
 *
 * Uses the new datetime-core infrastructure for:
 * - Reliable click-outside detection
 * - Unified scroll handling
 * - CSS variable theming
 * - Keyboard navigation
 *
 * Supports both calendar popup and native HTML5 picker.
 */

import type { CellEditor, EditorParams, ValidationResult } from '../../cell-editor.interface';
import type { DateEditorOptions, ResolvedDateEditorOptions } from './types';
import type { DatetimeTheme } from '../../../datetime-core';
import {
  PopupManager,
  parseDate,
  formatDateForDisplay,
  formatDateForCalendar,
  isDateInRange,
  setupDatetimeKeyboard,
  ThemeManager,
} from '../../../datetime-core';

/**
 * DateEditor - Date input editor for cell editing
 *
 * @example
 * ```typescript
 * const editor = new DateEditor({
 *   format: 'DD/MM/YYYY',
 *   required: true,
 *   useCalendarPopup: true,
 *   theme: 'dark',
 * });
 * ```
 */
export class DateEditor implements CellEditor<Date | null> {
  private options: ResolvedDateEditorOptions;
  private ctorOptions: DateEditorOptions;
  private container: HTMLElement | null = null;
  private inputElement: HTMLInputElement | null = null;
  private calendarWrapper: HTMLDivElement | null = null;
  private popup: HTMLDivElement | null = null;
  private calendar: any = null;
  private params: EditorParams | null = null;
  private initialValue: Date | null = null;
  private currentValue: Date | null = null;
  private isDestroyed: boolean = false;
  private cleanup: (() => void) | null = null;
  private calendarCleanup: (() => void) | null = null;
  private initGeneration: number = 0;
  private blurTimerId: ReturnType<typeof setTimeout> | null = null;
  private selectCommitTimerId: ReturnType<typeof setTimeout> | null = null;
  private autoFocusRafId: number | null = null;
  private showPopupRafId: number | null = null;
  private popupManager: PopupManager;
  /** Theme was auto-detected (no explicit caller theme) — re-resolve once the
   *  editor container is attached to the grid (init runs before the append). */
  private themeAutoDetected: boolean = false;

  constructor(options: DateEditorOptions = {}) {
    this.ctorOptions = options;
    this.options = this.resolveOptions(options);
    this.popupManager = PopupManager.getInstance();
    this.applyTheme();
  }

  /** Sync the datetime ThemeManager to the resolved (non-auto) theme. */
  private applyTheme(): void {
    if (this.options.theme !== 'auto') {
      ThemeManager.getInstance().setTheme(this.options.theme);
    }
  }

  /**
   * Resolve the datetime theme from the grid container / page when the caller
   * didn't set one. Walks up from the editor cell for a theme marker the grid's
   * own theme manager stamps on its container (`data-theme`, `.zg-theme-dark`)
   * or a host `[data-theme]`; falls back to 'auto' (system) when none is found.
   */
  private detectTheme(el: HTMLElement): DatetimeTheme {
    let node: HTMLElement | null = el;
    while (node) {
      const attr = node.getAttribute('data-theme') ?? node.getAttribute('data-zg-datetime-theme');
      if (attr === 'dark' || attr === 'light') return attr;
      if (node.classList.contains('zg-theme-dark')) return 'dark';
      if (node.classList.contains('zg-theme-light')) return 'light';
      node = node.parentElement;
    }
    // Fallback to the page root (e.g. a host that themes off <html data-theme>)
    // when the walk finds nothing — the editor container may still be detached.
    const rootAttr = document.documentElement.getAttribute('data-theme');
    if (rootAttr === 'dark' || rootAttr === 'light') return rootAttr;
    if (document.documentElement.classList.contains('zg-theme-dark')) return 'dark';
    return 'auto';
  }

  private resolveOptions(options: DateEditorOptions): ResolvedDateEditorOptions {
    return {
      format: options.format ?? 'DD/MM/YYYY',
      type: options.type ?? 'date',
      minDate: options.minDate ? parseDate(options.minDate) : null,
      maxDate: options.maxDate ? parseDate(options.maxDate) : null,
      placeholder: options.placeholder ?? 'Select date...',
      required: options.required ?? false,
      className: options.className ?? 'zg-date-editor',
      theme: options.theme ?? 'light',
      autoFocus: options.autoFocus ?? true,
      useCalendarPopup: options.useCalendarPopup ?? true,
      commitOnBlur: options.commitOnBlur ?? true,
      closeOnScroll: options.closeOnScroll ?? true,
      validator: options.validator,
    };
  }

  init(container: HTMLElement, value: Date | null, params: EditorParams): void {
    // Clean up any previous init state so re-init never leaks timers/popups/calendars.
    if (this.container || this.popup || this.calendar || this.cleanup) {
      this.destroy();
    }
    this.isDestroyed = false;
    const initGen = ++this.initGeneration;
    this.params = params;
    this.container = container;

    // Merge declarative editorOptions (params.options) over the constructor
    // options, so `editor: 'date'` + `editorOptions` configures the editor the
    // same way the instance form (`new DateEditor({...})`) and the sibling
    // built-in editors (number/select/checkbox/text) already do. Only defined
    // keys override, preserving the constructor-resolved defaults otherwise, and
    // the merged options are re-resolved (parses min/max, re-applies the theme).
    const declarative = params.options as DateEditorOptions | undefined;
    const merged: DateEditorOptions = { ...this.ctorOptions };
    if (declarative) {
      for (const key of Object.keys(declarative) as (keyof DateEditorOptions)[]) {
        const value = declarative[key];
        if (value !== undefined) {
          (merged as Record<string, unknown>)[key] = value;
        }
      }
    }

    // When neither the constructor nor editorOptions set an explicit theme,
    // follow the grid/page theme instead of the hardcoded 'light' default. The
    // calendar popup mounts on document.body (outside the grid container), so it
    // never inherits the grid container's [data-theme]; ThemeManager stamps the
    // resolved theme's vars on :root, which does reach the body-level popup, and
    // vanilla-calendar-pro's selectedTheme follows it too.
    if (this.ctorOptions.theme === undefined && declarative?.theme === undefined) {
      this.themeAutoDetected = true;
      merged.theme = this.detectTheme(container);
    }

    this.options = this.resolveOptions(merged);
    this.applyTheme();

    this.initialValue = parseDate(value);
    this.currentValue = this.initialValue;

    container.innerHTML = '';

    // Create wrapper
    const wrapper = document.createElement('div');
    wrapper.className = `${this.options.className}-wrapper zg-datetime-container`;
    wrapper.style.cssText = 'position: relative; width: 100%; height: 100%;';

    // Create input element
    this.inputElement = this.createInputElement();
    wrapper.appendChild(this.inputElement);

    container.appendChild(wrapper);

    if (this.options.useCalendarPopup) {
      // Create popup and calendar
      this.popup = this.createPopup();
      this.calendarWrapper = this.createCalendarWrapper();
      this.popup.appendChild(this.calendarWrapper);
      document.body.appendChild(this.popup);

      // Initialize calendar
      this.initializeCalendar(initGen).then(() => {
        if (this.isDestroyed || initGen !== this.initGeneration) return;
        // Use requestAnimationFrame to ensure DOM layout is complete
        // This fixes popup positioning when the input element hasn't been laid out yet
        this.showPopupRafId = requestAnimationFrame(() => {
          this.showPopupRafId = null;
          if (!this.isDestroyed && initGen === this.initGeneration) {
            this.showPopup();
          }
        });
      });

      // Register popup with editor manager if available
      if (params.registerPopup) {
        params.registerPopup(this.popup);
      }
    }

    // Setup event handlers
    this.setupEventHandlers();

    // Auto-focus
    if (this.options.autoFocus) {
      this.autoFocusRafId = requestAnimationFrame(() => {
        this.autoFocusRafId = null;
        if (!this.isDestroyed && initGen === this.initGeneration) {
          this.focus();
        }
      });
    }
  }

  private createInputElement(): HTMLInputElement {
    const input = document.createElement('input');
    input.type = this.options.useCalendarPopup ? 'text' : this.options.type;
    input.className = `${this.options.className}-input zg-datetime-input`;
    input.placeholder = this.options.placeholder;

    if (this.currentValue) {
      if (this.options.useCalendarPopup) {
        input.value = formatDateForDisplay(this.currentValue, this.options.format);
      } else {
        input.value = this.formatForNativeInput(this.currentValue);
      }
    }

    // Set min/max for native picker
    if (!this.options.useCalendarPopup) {
      if (this.options.minDate) {
        input.min = this.formatForNativeInput(this.options.minDate);
      }
      if (this.options.maxDate) {
        input.max = this.formatForNativeInput(this.options.maxDate);
      }
    }

    // ARIA attributes
    input.setAttribute('aria-label', 'Date input');
    if (this.options.required) {
      input.required = true;
      input.setAttribute('aria-required', 'true');
    }

    return input;
  }

  private createPopup(): HTMLDivElement {
    const popup = document.createElement('div');
    popup.className = 'zg-datetime-popup zg-date-editor-popup';
    popup.style.display = 'none';
    popup.style.zIndex = '9999';
    return popup;
  }

  private createCalendarWrapper(): HTMLDivElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'zg-datetime-calendar-wrapper';
    return wrapper;
  }

  private async initializeCalendar(initGen: number): Promise<void> {
    const wrapper = this.calendarWrapper;
    if (!wrapper) return;

    const { minDate, maxDate } = this.options;

    const calendarOptions: any = {
      type: 'default',
      selectionDatesMode: 'single',
      enableJumpToSelectedDate: true,
      // Follow the editor's resolved theme instead of the library's 'system'
      // default, which would render dark on a dark OS even when the grid is on a
      // light theme. Point themeAttrDetect at ThemeManager's own namespaced
      // attribute (stamped on <html> by applyTheme above) rather than the host's
      // plain [data-theme]: the calendar then tracks exactly the theme we
      // resolved from the grid, and re-applies on grid theme changes. (Passing
      // `false` here is documented but throws in the pinned build, which calls
      // .replace() on it unconditionally.)
      selectedTheme: this.options.theme === 'auto' ? 'system' : this.options.theme || 'light',
      themeAttrDetect: 'html[data-zg-datetime-theme]',
      dateMin: minDate ? formatDateForCalendar(minDate) : '1900-01-01',
      dateMax: maxDate ? formatDateForCalendar(maxDate) : '2099-12-31',
      onClickDate: (self: any, event: any) => {
        const dateEl = (event?.target as HTMLElement)?.closest?.('[data-vc-date]');
        const dateStr =
          (dateEl as HTMLElement)?.dataset?.['vcDate'] ||
          (self?.context?.selectedDates?.[0] ?? null);
        if (dateStr) {
          const selectedDate = parseDate(dateStr);
          if (selectedDate && !isNaN(selectedDate.getTime())) {
            this.handleDateSelect(selectedDate);
          }
        }
      },
    };

    if (this.currentValue) {
      calendarOptions.selectedDates = [formatDateForCalendar(this.currentValue)];
      calendarOptions.selectedMonth = this.currentValue.getMonth();
      calendarOptions.selectedYear = this.currentValue.getFullYear();
    }

    try {
      const { Calendar } = await import('vanilla-calendar-pro');
      if (this.isDestroyed || initGen !== this.initGeneration || !wrapper.isConnected) {
        return;
      }
      // By now the editor manager has appended our container to the grid (init
      // runs before that append). If the theme was auto-detected, re-resolve it
      // from the now-attached container so the body-level popup matches the grid
      // even when the page root carries no theme marker.
      if (this.themeAutoDetected && this.container) {
        const detected = this.detectTheme(this.container);
        if (detected !== this.options.theme) {
          this.options = { ...this.options, theme: detected };
          this.applyTheme();
        }
        calendarOptions.selectedTheme =
          this.options.theme === 'auto' ? 'system' : this.options.theme || 'light';
      }
      const instance = new Calendar(wrapper, calendarOptions);
      const cleanup = instance.init();
      if (this.isDestroyed || initGen !== this.initGeneration) {
        if (typeof cleanup === 'function') cleanup();
        if (typeof instance.destroy === 'function') instance.destroy();
        return;
      }
      this.calendar = instance;
      this.calendarCleanup = typeof cleanup === 'function' ? cleanup : null;
    } catch (error) {
      if (!this.isDestroyed && initGen === this.initGeneration) {
        console.error('DateEditor: Failed to load vanilla-calendar-pro:', error);
      }
    }
  }

  private setupEventHandlers(): void {
    if (!this.inputElement) return;

    const cleanupFns: (() => void)[] = [];

    // Input change handler (for native picker)
    if (!this.options.useCalendarPopup) {
      const handleChange = () => {
        const value = this.inputElement?.value;
        if (value) {
          this.currentValue = parseDate(value);
          this.params?.onChange?.(this.currentValue);
        } else {
          this.currentValue = null;
          this.params?.onChange?.(null);
        }
      };
      this.inputElement.addEventListener('change', handleChange);
      cleanupFns.push(() => this.inputElement?.removeEventListener('change', handleChange));
    }

    // Input handler (for popup mode typed values)
    if (this.options.useCalendarPopup) {
      const handleInput = () => {
        const value = this.inputElement?.value.trim() ?? '';
        this.currentValue = value ? parseDate(value) : null;
        this.params?.onChange?.(this.currentValue);
        this.syncCalendarSelection(this.currentValue);
      };
      this.inputElement.addEventListener('input', handleInput);
      cleanupFns.push(() => this.inputElement?.removeEventListener('input', handleInput));
    }

    // Blur handler
    if (this.options.commitOnBlur) {
      const handleBlur = (e: FocusEvent) => {
        if (this.isDestroyed) return;

        // Check if focus is moving to popup
        const relatedTarget = e.relatedTarget as HTMLElement;
        if (this.popup?.contains(relatedTarget) || this.calendarWrapper?.contains(relatedTarget)) {
          return;
        }

        // Commit on blur
        if (this.blurTimerId !== null) {
          clearTimeout(this.blurTimerId);
        }
        this.blurTimerId = setTimeout(() => {
          this.blurTimerId = null;
          if (!this.isDestroyed && (!this.popup || !this.popupManager.isOpen(this.popup))) {
            this.commit();
          }
        }, 100);
      };
      this.inputElement.addEventListener('blur', handleBlur);
      cleanupFns.push(() => this.inputElement?.removeEventListener('blur', handleBlur));
    }

    // Click to show popup
    if (this.options.useCalendarPopup) {
      const handleClick = () => {
        if (!this.popupManager.isOpen(this.popup!)) {
          this.showPopup();
        }
      };
      this.inputElement.addEventListener('click', handleClick);
      cleanupFns.push(() => this.inputElement?.removeEventListener('click', handleClick));
    }

    // Keyboard navigation
    const cleanupKeyboard = setupDatetimeKeyboard(this.container!, {
      onEscape: () => this.cancel(),
      onEnter: () => this.commit(),
    });
    cleanupFns.push(cleanupKeyboard);

    this.cleanup = () => {
      cleanupFns.forEach((fn) => fn());
    };
  }

  private syncCalendarSelection(date: Date | null): void {
    if (!this.calendar) return;

    const selectedDates = date ? [formatDateForCalendar(date)] : [];
    if (typeof this.calendar.set === 'function') {
      this.calendar.set(
        {
          selectedDates,
          ...(date ? { selectedMonth: date.getMonth(), selectedYear: date.getFullYear() } : {}),
        },
        { dates: true, month: Boolean(date), year: Boolean(date) }
      );
    } else if (typeof this.calendar.update === 'function') {
      this.calendar.update();
    }
  }

  private showPopup(): void {
    if (!this.popup || !this.inputElement) return;

    // Build scroll options with grid's scroll container if available
    const scrollOptions: any = {
      closeOnOutOfView: this.options.closeOnScroll,
    };
    if (this.params?.scrollContainer) {
      scrollOptions.additionalScrollContainers = [this.params.scrollContainer];
    }

    this.popupManager.open({
      popup: this.popup,
      anchor: this.inputElement,
      onClose: () => {
        // Popup closed
      },
      additionalElements: this.calendarWrapper ? [this.calendarWrapper] : undefined,
      positionOptions: {
        placement: 'bottom-start',
        offset: 4,
      },
      scrollOptions,
    });
  }

  private hidePopup(): void {
    if (this.popup) {
      this.popupManager.close(this.popup);
    }
  }

  private handleDateSelect(date: Date): void {
    if (this.isDestroyed) return;

    // Validate
    if (this.options.validator) {
      const result = this.options.validator(date);
      if (result !== true) {
        return;
      }
    }

    // Check range
    if (!isDateInRange(date, this.options.minDate, this.options.maxDate)) {
      return;
    }

    this.currentValue = date;

    // Update input
    if (this.inputElement) {
      this.inputElement.value = formatDateForDisplay(date, this.options.format);
    }

    // Notify change
    this.params?.onChange?.(date);

    // Close popup and commit
    this.hidePopup();
    if (this.selectCommitTimerId !== null) {
      clearTimeout(this.selectCommitTimerId);
    }
    this.selectCommitTimerId = setTimeout(() => {
      this.selectCommitTimerId = null;
      this.commit();
    }, 50);
  }

  private formatForNativeInput(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');

    switch (this.options.type) {
      case 'datetime-local':
        return `${year}-${month}-${day}T${hours}:${minutes}`;
      case 'time':
        return `${hours}:${minutes}`;
      default:
        return `${year}-${month}-${day}`;
    }
  }

  private commit(): void {
    if (this.isDestroyed || !this.params) return;

    const validationResult = this.isValid();
    if (
      validationResult === true ||
      (typeof validationResult === 'object' && validationResult.valid)
    ) {
      this.params.onComplete?.(this.currentValue, false);
    }
  }

  private cancel(): void {
    if (this.isDestroyed || !this.params) return;

    this.hidePopup();
    this.params.onComplete?.(this.initialValue, true);
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.cancel();
      return true;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.commit();
      return true;
    }

    return true;
  }

  getValue(): Date | null {
    // If input has been modified directly, parse the current value
    if (this.inputElement?.value && this.currentValue === null) {
      const parsed = parseDate(this.inputElement.value);
      if (parsed) {
        this.currentValue = parsed;
      }
    }
    return this.currentValue;
  }

  isValid(): boolean | ValidationResult {
    const value = this.currentValue;

    // Required check
    if (this.options.required && !value) {
      return { valid: false, message: 'Date is required' };
    }

    // Range check
    if (value) {
      if (this.options.minDate && value < this.options.minDate) {
        return { valid: false, message: 'Date is before minimum allowed' };
      }
      if (this.options.maxDate && value > this.options.maxDate) {
        return { valid: false, message: 'Date is after maximum allowed' };
      }
    }

    // Custom validator
    if (this.options.validator) {
      const result = this.options.validator(value);
      if (result === true) {
        return true;
      }
      if (typeof result === 'string') {
        return { valid: false, message: result };
      }
      return { valid: false };
    }

    return true;
  }

  focus(): void {
    this.inputElement?.focus();
  }

  destroy(): void {
    this.isDestroyed = true;
    this.initGeneration++;

    // Cancel pending timers and animation frames
    if (this.blurTimerId !== null) {
      clearTimeout(this.blurTimerId);
      this.blurTimerId = null;
    }
    if (this.selectCommitTimerId !== null) {
      clearTimeout(this.selectCommitTimerId);
      this.selectCommitTimerId = null;
    }
    if (this.autoFocusRafId !== null) {
      cancelAnimationFrame(this.autoFocusRafId);
      this.autoFocusRafId = null;
    }
    if (this.showPopupRafId !== null) {
      cancelAnimationFrame(this.showPopupRafId);
      this.showPopupRafId = null;
    }

    // Clean up event handlers
    if (this.cleanup) {
      this.cleanup();
      this.cleanup = null;
    }

    // Close and unregister popup
    if (this.popup) {
      this.hidePopup();
      if (this.params?.unregisterPopup) {
        this.params.unregisterPopup(this.popup);
      }
    }

    // Destroy calendar
    if (this.calendarCleanup) {
      try {
        this.calendarCleanup();
      } catch (_error) {
        // Ignore errors during cleanup
      }
      this.calendarCleanup = null;
    }
    if (this.calendar && typeof this.calendar.destroy === 'function') {
      try {
        this.calendar.destroy();
      } catch (_error) {
        // Ignore errors during cleanup
      }
      this.calendar = null;
    }

    // Remove popup from DOM
    this.popup?.remove();

    // Remove input
    this.inputElement?.remove();

    // Clear references
    this.container = null;
    this.inputElement = null;
    this.calendarWrapper = null;
    this.popup = null;
    this.params = null;
    this.initialValue = null;
    this.currentValue = null;
  }
}

/**
 * Factory function to create DateEditor
 */
export function createDateEditor(options: DateEditorOptions = {}): DateEditor {
  return new DateEditor(options);
}
