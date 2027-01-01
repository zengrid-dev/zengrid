import { useMemo, useRef, useState } from 'react';
import { ZenGrid, TextEditor, DropdownEditor } from '@zengrid/react';
import type { ColumnDef, GridEvents, Zengrid } from '@zengrid/react';

const ROW_COUNT = 100_000;

const STATUSES = ['Todo', 'In Progress', 'Review', 'Done', 'Blocked'] as const;
const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'] as const;
const ASSIGNEES = [
  'Alice Chen',
  'Bob Martinez',
  'Carol Wu',
  'David Kim',
  'Eva Patel',
  'Frank Liu',
  'Grace Obi',
  'Henry Park',
] as const;
const TASK_WORDS = [
  'Implement',
  'Fix',
  'Refactor',
  'Optimize',
  'Document',
  'Test',
  'Review',
  'Deploy',
] as const;

function generateData(count: number): any[][] {
  const data: any[][] = [];
  for (let i = 0; i < count; i++) {
    data.push([
      `TASK-${String(i + 1).padStart(6, '0')}`,
      `${TASK_WORDS[i % TASK_WORDS.length]} feature #${(i % 997) + 1}`,
      STATUSES[i % STATUSES.length],
      PRIORITIES[i % PRIORITIES.length],
      ASSIGNEES[i % ASSIGNEES.length],
      (i % 400) / 4,
    ]);
  }
  return data;
}

const sortableHeader = (text: string): ColumnDef['header'] => ({
  text,
  type: 'sortable',
  sortIndicator: { show: true, position: 'trailing' },
  interactive: true,
});

const COLUMNS: ColumnDef[] = [
  { field: 'id', header: sortableHeader('ID'), width: 120, sortable: true },
  {
    field: 'task',
    header: sortableHeader('Task'),
    width: 300,
    sortable: true,
    editable: true,
    editor: new TextEditor({ maxLength: 200 }),
  },
  {
    field: 'status',
    header: sortableHeader('Status'),
    width: 140,
    sortable: true,
    editable: true,
    editor: new DropdownEditor({
      options: STATUSES.map((s) => ({ label: s, value: s })),
    }),
  },
  {
    field: 'priority',
    header: sortableHeader('Priority'),
    width: 120,
    sortable: true,
    editable: true,
    editor: new DropdownEditor({
      options: PRIORITIES.map((p) => ({ label: p, value: p })),
    }),
  },
  { field: 'assignee', header: sortableHeader('Assignee'), width: 160, sortable: true },
  {
    field: 'hours',
    header: sortableHeader('Hours'),
    width: 100,
    sortable: true,
    editable: true,
    editor: new TextEditor({ type: 'number' }),
  },
];

export function App() {
  const gridRef = useRef<Zengrid | null>(null);
  const data = useMemo(() => generateData(ROW_COUNT), []);
  const [sortState, setSortState] = useState<string>('none');
  const [lastEdit, setLastEdit] = useState<string>('none');

  const onSortChange = (payload: GridEvents['sort:change']) => {
    const state = payload.sortState;
    setSortState(
      state && state.length > 0
        ? state.map((s) => `${COLUMNS[s.column]?.field ?? s.column}:${s.direction}`).join(', ')
        : 'cleared'
    );
  };

  const onEditCommit = (payload: GridEvents['edit:commit']) => {
    const { cell, newValue } = payload;
    setLastEdit(`row ${cell.row}, col ${cell.col} -> ${String(newValue)}`);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>ZenGrid React Demo</h1>
        <div className="app-stats">
          <span>
            rows: <output id="row-count">{data.length}</output>
          </span>
          <span>
            sort: <output id="sort-state">{sortState}</output>
          </span>
          <span>
            last edit: <output id="last-edit">{lastEdit}</output>
          </span>
        </div>
      </header>
      <div className="grid-host">
        <ZenGrid
          ref={gridRef}
          data={data}
          columns={COLUMNS}
          rowHeight={36}
          enableSelection
          enableMultiSelection
          enableColumnResize
          enableColumnDrag
          enableKeyboardNavigation
          onSortChange={onSortChange}
          onEditCommit={onEditCommit}
        />
      </div>
    </div>
  );
}
