import type { OperatorOption } from './filter-ui-types';
import type { PartApplier } from './filter-popup-customize';
import {
  appendRow,
  applyConditionValue,
  createButton,
  createValueInput,
} from './filter-popup-dom';

export interface ConditionRow {
  element: HTMLElement;
  operatorSelect: HTMLSelectElement;
  valueInput: HTMLInputElement;
  valueInputTo: HTMLInputElement;
  removeBtn: HTMLButtonElement;
  editBtn: HTMLButtonElement;
  setCollapsed(collapsed: boolean): void;
}

function createOperatorSelect(operators: OperatorOption[]): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'zg-filter-popup__select';
  operators.forEach((op) => {
    const option = document.createElement('option');
    option.value = op.value;
    option.textContent = op.label;
    select.appendChild(option);
  });
  return select;
}

function formatSummary(
  operators: OperatorOption[],
  operatorSelect: HTMLSelectElement,
  valueInput: HTMLInputElement,
  valueInputTo: HTMLInputElement
): string {
  const op = operators.find((item) => item.value === operatorSelect.value);
  const label = op?.label ?? operatorSelect.value;
  const valueCount = op?.valueCount ?? 1;
  if (valueCount === 0) return label;
  if (valueCount === 2) return `${label} ${valueInput.value} – ${valueInputTo.value}`.trim();
  return valueInput.value ? `${label} ${valueInput.value}` : label;
}

export function createConditionRow(
  condition: { operator: string; value?: any } | undefined,
  operators: OperatorOption[],
  dropdownType: string,
  onRemove: () => void,
  applyPart?: PartApplier
): ConditionRow {
  const rawElement = document.createElement('div');
  rawElement.className = 'zg-filter-popup__condition';

  const summary = document.createElement('div');
  summary.className = 'zg-filter-popup__condition-summary';
  summary.style.display = 'none';

  const summaryText = document.createElement('span');
  summaryText.className = 'zg-filter-popup__condition-summary-text';
  const editBtn = createButton('zg-filter-popup__btn zg-filter-popup__btn--edit', 'Edit');
  summary.appendChild(summaryText);
  summary.appendChild(editBtn);

  const body = document.createElement('div');
  body.className = 'zg-filter-popup__condition-body';

  const rawOperatorSelect = createOperatorSelect(operators);
  const operatorSelect = applyPart
    ? applyPart('operatorSelect', rawOperatorSelect)
    : rawOperatorSelect;
  const rawValueInput = createValueInput(dropdownType);
  const valueInput = applyPart ? applyPart('valueInput', rawValueInput) : rawValueInput;
  const rawValueInputTo = createValueInput(dropdownType);
  const valueInputTo = applyPart ? applyPart('valueInputTo', rawValueInputTo) : rawValueInputTo;
  valueInputTo.style.display = 'none';

  const removeBtn = createButton('zg-filter-popup__btn zg-filter-popup__btn--remove', 'Remove');

  appendRow(body, 'Operator', operatorSelect);
  appendRow(body, 'Value', valueInput, valueInputTo);
  const actions = document.createElement('div');
  actions.className = 'zg-filter-popup__condition-actions';
  actions.appendChild(removeBtn);
  body.appendChild(actions);

  rawElement.appendChild(summary);
  rawElement.appendChild(body);

  const updateInputs = () => {
    const valueCount = operators.find((op) => op.value === operatorSelect.value)?.valueCount ?? 1;
    valueInput.style.display = valueCount === 0 ? 'none' : '';
    valueInputTo.style.display = valueCount === 2 ? '' : 'none';
  };

  operatorSelect.addEventListener('change', updateInputs);
  removeBtn.addEventListener('click', onRemove);
  applyConditionValue(condition, operatorSelect, valueInput, valueInputTo);
  updateInputs();

  const setCollapsed = (collapsed: boolean) => {
    if (collapsed) {
      summaryText.textContent = formatSummary(operators, operatorSelect, valueInput, valueInputTo);
      summary.style.display = '';
      body.style.display = 'none';
    } else {
      summary.style.display = 'none';
      body.style.display = '';
    }
    rawElement.classList.toggle('zg-filter-popup__condition--collapsed', collapsed);
  };

  const element = applyPart ? applyPart('conditionRow', rawElement) : rawElement;
  return { element, operatorSelect, valueInput, valueInputTo, removeBtn, editBtn, setCollapsed };
}
