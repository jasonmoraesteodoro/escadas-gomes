import type { Data } from './ledger';
export const sample: Data = {
  partners: [
    {
      id: 'p1',
      name: 'Paulo Dias',
      role: 'Parceiro',
      fixed: false,
      rate: 5,
      client_id: null,
      active: true,
      pix: '',
      phone: '',
    },
  ],
  groups: [
    'Viga Central',
    'Flutuante',
    'Cascata',
    'Escada Simples',
    'Materiais',
    'Operação',
    'Aportes',
  ].map((name, i) => ({
    id: 'g' + i,
    name,
    kind: i === 4 || i === 5 ? 'despesa' : 'receita',
    in_dre: i !== 6,
  })),
  subs: [
    'Entrada',
    'Parcela final',
    'Entrada',
    'Parcela final',
    'Entrada',
    'Parcela final',
    'Entrada',
    'Parcela final',
    'Cimento',
    'Ferragens',
    'Transporte',
    'Ferramentas',
  ].map((name, i) => ({
    id: 's' + i,
    name,
    category_id: 'g' + Math.floor(i / 2),
  })),
  entries: [],
};
for (let n = 0; n < 24; n++) {
  const month = n % 12,
    year = new Date().getFullYear() - 1 + Math.floor(n / 12);
  const series = [
    2800, 3500, 1400, 500, 1700, 2300, 800, 950, 780, 1250, 360, 420,
  ];
  series.forEach((v, i) => {
    const sub = sample.subs[i],
      g = sample.groups[Math.floor(i / 2)];
    sample.entries.push({
      id: n + '-' + i,
      kind: g.kind,
      amount: Math.round(v * (0.6 + ((n * 13 + i * 7) % 11) / 10)),
      description: sub.name + ' · ' + g.name,
      occurred_on:
        year +
        '-' +
        String(month + 1).padStart(2, '0') +
        '-' +
        String(26 - i * 2).padStart(2, '0'),
      category_id: g.id,
      subcategory_id: sub.id,
      settled: !(n === 23 && i % 3 === 0),
    });
  });
}
