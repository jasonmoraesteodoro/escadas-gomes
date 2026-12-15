import { useState } from 'react';
export type SortDir = 'asc' | 'desc';
export function useSort(initialCol: string, initialDir: SortDir = 'asc') {
  const [sortCol, setSortCol] = useState(initialCol);
  const [sortDir, setSortDir] = useState<SortDir>(initialDir);
  const toggle = (col: string) => {
    if (col === sortCol) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    else {
      setSortCol(col);
      setSortDir('asc');
    }
  };
  return { sortCol, sortDir, toggle };
}
