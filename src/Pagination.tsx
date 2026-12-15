import { useRef, useState } from 'react';

// Agenda, indicadores e busca precisam da base completa, mesmo com limites do PostgREST.
export async function readBatches<T extends { id: string }>(
  fetch: (offset: number) => PromiseLike<{
    data: T[] | null;
    error: unknown;
    count: number | null;
  }>,
) {
  const data: T[] = [];
  const seen = new Set<string>();
  for (;;) {
    const result = await fetch(data.length);
    if (result.error) return { data, error: result.error };
    const rows = result.data ?? [];
    if (!rows.length)
      return {
        data,
        error: result.count !== null && data.length < result.count,
      };
    for (const row of rows) {
      if (seen.has(row.id)) return { data, error: true };
      seen.add(row.id);
      data.push(row);
    }
    if (result.count !== null && data.length >= result.count)
      return { data, error: null };
  }
}

const sizes = [10, 20, 50, 100];
export function usePagination<T>(
  rows: T[],
  list: string,
  criteria: unknown[],
  defaultSize = 20,
) {
  const key = 'escadas.pageSize.' + list;
  const [size, resize] = useState(() => {
    try {
      const n = Number(localStorage.getItem(key));
      return sizes.includes(n) ? n : defaultSize;
    } catch {
      return defaultSize;
    }
  });
  const filter = JSON.stringify(criteria);
  const [state, set] = useState({ filter, page: 1 });
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = state.filter === filter ? Math.min(state.page, pages) : 1;
  if (state.filter !== filter || state.page !== page) set({ filter, page });
  const start = (page - 1) * size;
  const table = useRef<HTMLDivElement>(null);
  function go(next: number) {
    set({ filter, page: next });
    table.current?.scrollIntoView({ block: 'start' });
  }
  const links = Array.from(new Set([1, page - 1, page, page + 1, pages]))
    .filter((n) => n > 0 && n <= pages)
    .sort((a, b) => a - b);
  return {
    table,
    items: rows.slice(start, start + size),
    footer: rows.length > 0 && (
      <nav className="list-pager" aria-label={'Paginação de ' + list}>
        <span aria-live="polite">
          Exibindo {start + 1} a {Math.min(start + size, rows.length)} de{' '}
          {rows.length} {rows.length === 1 ? 'registro' : 'registros'}
        </span>
        <label>
          Por página{' '}
          <select
            value={size}
            onChange={(e) => {
              const n = Number(e.target.value);
              resize(n);
              go(1);
              try {
                localStorage.setItem(key, String(n));
              } catch {
                /* Navegação privada */
              }
            }}
          >
            {sizes.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        {pages > 1 && (
          <div>
            <button disabled={page === 1} onClick={() => go(page - 1)}>
              Anterior
            </button>
            {links.map((n, i) => (
              <span key={n}>
                {n - links[i - 1] > 1 && ' … '}
                <button
                  aria-label={'Página ' + n}
                  aria-current={n === page ? 'page' : undefined}
                  onClick={() => go(n)}
                >
                  {n}
                </button>
              </span>
            ))}
            <button disabled={page === pages} onClick={() => go(page + 1)}>
              Próxima
            </button>
          </div>
        )}
      </nav>
    ),
  };
}
