import { DestroyRef, Directive, forwardRef, inject } from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';
import { ZenGridComponent } from '../components/zen-grid.component';

@Directive({
  selector: 'zen-grid[formControl],zen-grid[formControlName],zen-grid[ngModel]',
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => ZenGridValueAccessorDirective),
      multi: true,
    },
  ],
})
export class ZenGridValueAccessorDirective implements ControlValueAccessor {
  private readonly grid = inject(ZenGridComponent);
  private readonly destroyRef = inject(DestroyRef);
  private onChange: (value: any[][]) => void = () => {};
  private onTouched: () => void = () => {};
  private disabled = false;

  constructor() {
    const dataSub = this.grid.dataChange.subscribe(() => {
      if (this.disabled) return;
      this.onChange(this.grid.data());
    });

    const editSub = this.grid.editCommit.subscribe(() => {
      if (this.disabled) return;
      this.onChange(this.grid.data());
    });

    this.destroyRef.onDestroy(() => {
      dataSub.unsubscribe();
      editSub.unsubscribe();
    });
  }

  get isDisabled(): boolean {
    return this.disabled;
  }

  writeValue(value: any[][] | null | undefined): void {
    this.grid.setData(Array.isArray(value) ? value : []);
  }

  registerOnChange(fn: (value: any[][]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    if (isDisabled) {
      this.grid.editingApi?.cancelEdit?.();
    }
  }

  markTouched(): void {
    this.onTouched();
  }
}
