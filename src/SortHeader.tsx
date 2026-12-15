import { ArrowDown, ArrowUp } from 'lucide-react';
import type { SortDir } from './useSort';
export function SortHeader({
  label,
  column,
  sortCol,
  sortDir,
  onSort,
}: {
  label: string;
  column: string;
  sortCol: string;
  sortDir: SortDir;
  onSort: (col: string) => void;
}) {
  const active = sortCol === column;
  return (
    <th
      aria-sort={
        active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined
      }
      className={active ? 'sort-active' : ''}
    >
      <button type="button" className="sort-btn" onClick={() => onSort(column)}>
        {label}
        {active ? (
          sortDir === 'asc' ? (
            <ArrowUp size={13} />
          ) : (
            <ArrowDown size={13} />
          )
        ) : (
          <ArrowDown size={13} className="sort-idle" />
        )}
      </button>
    </th>
  );
}
