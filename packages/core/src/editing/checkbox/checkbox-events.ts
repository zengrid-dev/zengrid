import type { EditorParams } from '../cell-editor.interface';
import type { CheckboxEditorOptions, CheckboxEditorState } from './checkbox-types';
import { CheckboxState } from './checkbox-state';

/**
 * Manages event handling for checkbox editor
 */
export class CheckboxEventManager {
  constructor(
    private state: CheckboxEditorState,
    private checkboxState: CheckboxState,
    private options: Required<Omit<CheckboxEditorOptions, 'validator'>> & {
      validator?: (value: boolean | null) => boolean | string;
    }
  ) {}

  /**
   * Attach event listeners for keyboard navigation and interaction
   *
   * @param checkbox - The checkbox element
   * @param params - Edit parameters
   */
  attachEventListeners(checkbox: HTMLInputElement, params: EditorParams): void {
    // Handle change events (click or space key toggles checkbox)
    checkbox.addEventListener('change', () => {
      this.updateAriaAttributes();

      // Call onChange callback if provided
      if (params.onChange) {
        const value = this.checkboxState.getValue(this.state.checkboxElement);
        params.onChange(value);
      }
    });

    // Click on container should toggle checkbox
    if (this.state.containerElement) {
      this.state.containerElement.addEventListener('click', (e: MouseEvent) => {
        // Only toggle if click wasn't directly on the checkbox
        // (checkbox handles its own clicks)
        if (e.target !== checkbox && !this.options.disabled) {
          e.preventDefault();
          this.toggleCheckbox();
        }
      });
    }

    // Blur handling
    if (this.options.stopOnBlur) {
      checkbox.addEventListener('blur', () => {
        // Honor the grid's stopEditingWhenCellsLoseFocus: skip the blur commit
        // when the editor is configured to persist on focus loss.
        if (params.stopEditingOnBlur === false) return;
        // Small delay to allow for other events to fire first
        setTimeout(() => {
          if (!this.state.isDestroyed) {
            this.handleCommit();
          }
        }, 100);
      });
    }

    // Own the Space key on the checkbox itself. The editor manager's keydown
    // handler only acts on Enter/Escape/Tab and never forwards to the editor's
    // onKeyDown, so without this the browser's native Space toggle runs — which
    // can only move checked ⇄ unchecked and never reaches the indeterminate
    // state. Drive the (possibly tri-state) cycle ourselves and suppress the
    // native toggle; Enter/Escape/Tab still bubble to the manager for commit/
    // cancel/tab.
    checkbox.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        e.stopPropagation();
        this.toggleCheckbox();
      }
    });

    // Prevent event propagation to grid
    checkbox.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
    });

    checkbox.addEventListener('mousedown', (e: MouseEvent) => {
      e.stopPropagation();
    });
  }

  /**
   * Toggle checkbox state, handling indeterminate if enabled.
   *
   * Two-state (default): checked ⇄ unchecked. Tri-state
   * (`allowIndeterminate`): cycles checked → unchecked → indeterminate →
   * checked, so every state is reachable from the keyboard/click (the previous
   * logic jumped checked → indeterminate and never landed on unchecked).
   */
  toggleCheckbox(): void {
    const el = this.state.checkboxElement;
    if (!el || this.options.disabled) return;

    if (this.options.allowIndeterminate) {
      if (el.indeterminate) {
        // Indeterminate → Checked
        el.indeterminate = false;
        el.checked = true;
      } else if (el.checked) {
        // Checked → Unchecked
        el.checked = false;
      } else {
        // Unchecked → Indeterminate
        el.indeterminate = true;
      }
    } else {
      el.checked = !el.checked;
    }

    this.updateAriaAttributes();

    // Trigger onChange callback
    if (this.state.params?.onChange) {
      const value = this.checkboxState.getValue(this.state.checkboxElement);
      this.state.params.onChange(value);
    }
  }

  /**
   * Update ARIA attributes based on current state
   */
  updateAriaAttributes(): void {
    if (!this.state.checkboxElement) return;

    const value = this.checkboxState.getCheckedState(this.state.checkboxElement);
    this.checkboxState.updateAriaChecked(this.state.checkboxElement, value);
  }

  /**
   * Handle commit action (Enter key or blur)
   */
  handleCommit(): void {
    if (this.state.isDestroyed || !this.state.params) return;

    // Commit the encoded value, but validate against the raw checked state.
    const value = this.checkboxState.getValue(this.state.checkboxElement);
    const validationResult = this.isValid(
      this.checkboxState.getCheckedState(this.state.checkboxElement)
    );

    // Check if valid
    let isValid = false;
    if (typeof validationResult === 'boolean') {
      isValid = validationResult;
    } else {
      isValid = validationResult.valid;
    }

    if (isValid) {
      this.state.params.onComplete?.(value, false);
    } else {
      // Validation failed - log warning but still complete with cancelled flag
      if (typeof validationResult === 'object' && validationResult.message) {
        console.warn('CheckboxEditor: Validation failed:', validationResult.message);
      } else {
        console.warn('CheckboxEditor: Validation failed for value:', value);
      }
      // Could choose to not commit, but for now we'll still commit
      this.state.params.onComplete?.(value, false);
    }
  }

  /**
   * Handle cancel action (Escape key)
   */
  handleCancel(): void {
    if (this.state.isDestroyed || !this.state.params) return;

    // Restore initial value before cancelling
    if (this.state.checkboxElement) {
      if (this.state.initialValue === null && this.options.allowIndeterminate) {
        this.state.checkboxElement.indeterminate = true;
        this.state.checkboxElement.checked = false;
      } else {
        this.state.checkboxElement.indeterminate = false;
        this.state.checkboxElement.checked = this.state.initialValue === true;
      }
      this.updateAriaAttributes();
    }

    const value = this.state.initialValue;
    this.state.params.onComplete?.(value, true);
  }

  /**
   * Check if current value is valid
   *
   * Runs the custom validator if provided.
   *
   * @param value - Value to validate
   * @returns True if valid, false otherwise, or ValidationResult object
   */
  private isValid(value: boolean | null): boolean | { valid: boolean; message?: string } {
    // Custom validator
    if (this.options.validator) {
      const result = this.options.validator(value);
      if (typeof result === 'boolean') {
        return result;
      }
      // If string is returned, it's an error message
      return {
        valid: false,
        message: result,
      };
    }

    return true;
  }

  /**
   * Handle key events
   *
   * @param event - Keyboard event
   * @returns True if handled, false to propagate
   */
  onKeyDown(event: KeyboardEvent): boolean {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.handleCommit();
      return true;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.handleCancel();
      return true;
    } else if (event.key === ' ' || event.key === 'Spacebar') {
      // Drive the toggle ourselves for every mode (including the tri-state
      // cycle) and suppress the input's native space toggle, which can only
      // move checked ⇄ unchecked and would never reach indeterminate.
      event.preventDefault();
      event.stopPropagation();
      this.toggleCheckbox();
      return true;
    }

    // Don't propagate other keys to grid (avoid navigation while editing)
    event.stopPropagation();
    return true;
  }
}
