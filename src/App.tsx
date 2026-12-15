import { readBatches, usePagination } from './Pagination';
import { ActionsBar, Lookup, Repeat } from './Records';
import { useRegistry, again, copyName, matches } from './registry';
import { Registry, useRecords } from './registry';
import { FormGuard, Profile } from './Records';
import {
  development,
  preview,
  resetPreview,
  usePreviewState,
} from './lib/preview';
import { useLedger } from './ledger';
import { sample } from './sample';
import { useCallback, useContext } from 'react';
import { Partners, ReferralFields } from './Commissions';
import { Referrals, initial, type Referral, usePaid } from './referrals';
import { Finance, Groups } from './Finance';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ArrowUpDown,
  ArrowDownAZ,
  ArrowDownZA,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  Building2,
  Cake,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  FileText,
  Hammer,
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Users,
  X,
  Copy,
  Eye,
  Download,
  Check,
  Pencil,
  MessageCircle,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

type View =
  'dashboard' | 'clients' | 'budgets' | 'agenda' | 'finance' | 'settings';
type Modal = 'client' | 'budget' | 'catalog' | 'budgetDetail' | null;
type CatalogKind = 'stair_types' | 'stair_sizes' | 'materials';
type Sex = 'masculino' | 'feminino' | 'outro' | '';
type Client = {
  created_at?: string;
  id: string;
  name: string;
  person_type: 'fisica' | 'juridica';
  cpf_cnpj: string;
  city: string;
  phone?: string;
  sex?: Sex;
  rg?: string;
  birth_date?: string | null;
  street?: string;
  number?: string;
  neighborhood?: string;
  state?: string;
  postal_code?: string;
};
type CatalogItem = {
  id: string;
  name?: string;
  label?: string;
  meters?: number;
  unit?: string;
  kind?: string;
  description?: string;
};
type Budget = Partial<Referral> &
  Partial<Terms> & {
    id: string;
    quote_number: number;
    total: number;
    status: string;
    created_at: string;
    clients: { name: string }[] | null;
    stair_types: { name: string }[] | null;
    stair_sizes: { label: string }[] | null;
    client_id?: string;
    stair_type_id?: string | null;
    stair_size_id?: string | null;
    budget_items?: BudgetLine[];
  };
type BudgetLine = {
  default_quantity?: number;
  material_unit?: string;
  material_description?: string;
  material_id: string;
  material_name: string;
  quantity: number;
  unit_price: number;
};

const money = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const quoteCode = (value: number) => String(value).padStart(4, '0');
const clientName = (budget: Budget) =>
  budget.clients?.[0]?.name ?? 'Cliente removido';
const stairName = (budget: Budget) =>
  budget.stair_types?.[0]?.name ?? 'Tipo não informado';
const sizeLabel = (budget: Budget) =>
  budget.stair_sizes?.[0]?.label ?? 'Medida não informada';
const escapeHtml = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"'`=/]/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
        '`': '&#96;',
        '=': '&#61;',
        '/': '&#47;',
      })[char] ?? char,
  );
const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const maskCPF = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  return d
    .replace(/(\d{3})(\d{3})(\d{3})(\d{1,2})/, '$1.$2.$3-$4')
    .replace(/(\d{3})(\d{3})(\d{3})/, '$1.$2.$3')
    .replace(/(\d{3})(\d{3})/, '$1.$2')
    .replace(/(\d{3})/, '$1');
};
const maskPhone = (raw: string) => {
  const digits = raw.replace(/\D/g, '');
  const phone = (/^55\d{10,11}$/.test(digits) ? digits.slice(2) : digits).slice(
    0,
    11,
  );
  if (phone.length <= 2) return phone;
  const subscriber = phone.slice(2);
  const split = phone.length === 11 ? 5 : 4;
  const tail = subscriber.length > split ? '-' + subscriber.slice(split) : '';
  return '(' + phone.slice(0, 2) + ') ' + subscriber.slice(0, split) + tail;
};
const calcAge = (birthDate: string | null | undefined) => {
  if (!birthDate) return null;
  const birth = new Date(birthDate + 'T12:00:00');
  if (isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age >= 0 && age < 150 ? age : null;
};
const isBirthdayThisWeek = (birthDate: string | null | undefined) => {
  if (!birthDate) return false;
  const birth = new Date(birthDate + 'T12:00:00');
  if (isNaN(birth.getTime())) return false;
  const now = new Date();
  const thisYear = now.getFullYear();
  let birthday = new Date(
    thisYear,
    birth.getMonth(),
    birth.getDate(),
    12,
    0,
    0,
  );
  if (
    birthday <
    new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
  )
    birthday = new Date(
      thisYear + 1,
      birth.getMonth(),
      birth.getDate(),
      12,
      0,
      0,
    );
  const diffDays = Math.floor(
    (birthday.getTime() -
      new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        0,
        0,
        0,
      ).getTime()) /
      86400000,
  );
  return diffDays >= 0 && diffDays <= 7;
};
const daysUntilBirthday = (birthDate: string | null | undefined) => {
  if (!birthDate) return null;
  const birth = new Date(birthDate + 'T12:00:00');
  if (isNaN(birth.getTime())) return null;
  const now = new Date();
  let birthday = new Date(
    now.getFullYear(),
    birth.getMonth(),
    birth.getDate(),
    12,
    0,
    0,
  );
  if (
    birthday <
    new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
  )
    birthday = new Date(
      now.getFullYear() + 1,
      birth.getMonth(),
      birth.getDate(),
      12,
      0,
      0,
    );
  return Math.floor(
    (birthday.getTime() -
      new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        0,
        0,
        0,
      ).getTime()) /
      86400000,
  );
};
const formatBirthday = (birthDate: string | null | undefined) => {
  if (!birthDate) return '';
  const birth = new Date(birthDate + 'T12:00:00');
  if (isNaN(birth.getTime())) return '';
  const months = [
    'jan',
    'fev',
    'mar',
    'abr',
    'mai',
    'jun',
    'jul',
    'ago',
    'set',
    'out',
    'nov',
    'dez',
  ];
  return `${birth.getDate()} ${months[birth.getMonth()]}`;
};

const demoClients: Client[] = [
  {
    id: 'demo-client-1',
    name: 'Mariana Oliveira',
    person_type: 'fisica',
    cpf_cnpj: '',
    rg: '42.781.903-1',
    sex: 'feminino',
    phone: '(31) 99876-5432',
    city: 'Belo Horizonte',
    neighborhood: 'Funcionários',
    state: 'MG',
    birth_date: '1990-11-18',
  },
  {
    id: 'demo-client-2',
    name: 'Almeida Arquitetura',
    person_type: 'juridica',
    cpf_cnpj: '12.345.678/0001-90',
    phone: '(31) 3333-4444',
    city: 'Nova Lima',
    neighborhood: 'Centro',
    state: 'MG',
  },
];
const demoBudgets: Budget[] = [
  {
    id: 'demo-budget-1',
    partner_id: 'p1',
    fixed: false,
    rate: 5,
    quote_number: 3,
    total: 18650,
    status: 'aprovado',
    created_at: '2026-10-28T12:00:00.000Z',
    client_id: 'demo-client-1',
    stair_type_id: 'demo-type-1',
    stair_size_id: 'demo-size-2',
    clients: [{ name: 'Mariana Oliveira' }],
    stair_types: [{ name: 'Escada flutuante' }],
    stair_sizes: [{ label: '3,20 m' }],
    budget_items: [
      {
        material_id: 'demo-material-1',
        material_name: 'Degrau em madeira',
        quantity: 14,
        unit_price: 0,
      },
      {
        material_id: 'demo-material-2',
        material_name: 'Guarda-corpo',
        quantity: 3.2,
        unit_price: 0,
      },
    ],
  },
  {
    id: 'demo-budget-2',
    quote_number: 2,
    total: 12400,
    status: 'pendente',
    created_at: '2026-10-24T12:00:00.000Z',
    client_id: 'demo-client-2',
    stair_type_id: 'demo-type-2',
    stair_size_id: 'demo-size-1',
    clients: [{ name: 'Almeida Arquitetura' }],
    stair_types: [{ name: 'Viga central' }],
    stair_sizes: [{ label: '2,80 m' }],
    budget_items: [
      {
        material_id: 'demo-material-1',
        material_name: 'Degrau em madeira',
        quantity: 12,
        unit_price: 0,
      },
    ],
  },
];
const demoStairTypes: CatalogItem[] = [
  { id: 'demo-type-1', name: 'Escada flutuante' },
  { id: 'demo-type-2', name: 'Viga central' },
];
const demoSizes: CatalogItem[] = [
  { id: 'demo-size-1', label: '2,80 m', meters: 2.8 },
  { id: 'demo-size-2', label: '3,20 m', meters: 3.2 },
];
const demoMaterials: CatalogItem[] = [
  {
    id: 'demo-material-1',
    name: 'Degrau em madeira',
    unit: 'un',
    description:
      'Degraus maciços em madeira tauari com 4 cm de espessura. Medidas conforme projeto.',
  },
  {
    id: 'demo-material-2',
    name: 'Guarda-corpo',
    unit: 'm',
    description:
      'Guarda-corpo em perfil de aço com acabamento eletrostático. Inclui instalação.',
  },
];

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const demoMode = preview;
  const [authReady, setAuthReady] = useState(false);
  const kits = useKits(demoMode, session?.user.id);
  const [days, setDays] = usePreviewState('days', 15);
  useEffect(() => {
    if (!session || demoMode) return;
    let active = true;
    void supabase
      .from('quote_preferences')
      .select('validity_days')
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        setDays(data?.validity_days ?? 15);
        if (error)
          showNotice(
            'Não foi possível consultar a validade padrão. Confira o prazo.',
          );
      });
    return () => {
      active = false;
    };
  }, [session, demoMode, setDays]);
  async function saveDays(value: number) {
    if (!demoMode) {
      if (!session) return false;
      const { error } = await supabase
        .from('quote_preferences')
        .upsert(
          { user_id: session.user.id, validity_days: value },
          { onConflict: 'user_id' },
        );
      if (error) return false;
    }
    setDays(value);
    return true;
  }
  const [view, setView] = useState<View>('dashboard');
  const [modal, setModal] = useState<Modal>(null);
  const [catalogKind, setCatalogKind] = useState<CatalogKind>('stair_types');
  const [clients, setClients] = usePreviewState<Client[]>(
    'Clients',
    preview ? demoClients : [],
  );
  const [budgets, setBudgets] = usePreviewState<Budget[]>(
    'Budgets',
    preview ? demoBudgets : [],
  );
  const [stairTypes, setStairTypes] = usePreviewState<CatalogItem[]>(
    'StairTypes',
    preview ? demoStairTypes : [],
  );
  const [sizes, setSizes] = usePreviewState<CatalogItem[]>(
    'Sizes',
    preview ? demoSizes : [],
  );
  const [materials, setMaterials] = usePreviewState<CatalogItem[]>(
    'Materials',
    preview ? demoMaterials : [],
  );
  const [search, setSearch] = useState('');

  const [notice, setNotice] = useState('');
  const timer = useRef<number>();
  const showNotice = (text: string) => {
    setNotice(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(''), 3500);
  };
  const records = useRecords(session?.user.id, showNotice);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [viewingBudget, setViewingBudget] = useState<Budget | null>(null);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [editingCatalogItem, setEditingCatalogItem] =
    useState<CatalogItem | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (preview) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => setSession(nextSession),
    );
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const close = () => {
      setUserMenuOpen(false);
      setNotifOpen(false);
    };
    if (userMenuOpen || notifOpen) {
      document.addEventListener('click', close);
      return () => document.removeEventListener('click', close);
    }
  }, [userMenuOpen, notifOpen]);

  const loadData = useCallback(
    async function loadData() {
      if (preview) return;

      const [
        clientResult,
        budgetResult,
        typeResult,
        sizeResult,
        materialResult,
      ] = await Promise.all([
        readBatches<Client>((offset) =>
          supabase
            .from('clients')
            .select<string, Client>(
              'id,created_at,name,person_type,cpf_cnpj,city,rg,sex,phone,street,number,neighborhood,state,postal_code,birth_date',
              { count: 'exact' },
            )
            .order('name')
            .order('id')
            .range(offset, offset + 499),
        ),
        readBatches<Budget>((offset) =>
          supabase
            .from(development ? 'quote_list' : 'budgets')
            .select<string, Budget>(
              development
                ? '*'
                : 'id,quote_number,total,status,created_at,partner_id,rate,fixed,received,validity_days,same_address,job_address,client_id,stair_type_id,stair_size_id,clients(name),stair_types(name),stair_sizes(label),budget_items(material_id,material_name,quantity,unit_price,default_quantity,material_unit,material_description)',
              { count: 'exact' },
            )
            .order('created_at', { ascending: false })
            .order('id')
            .range(offset, offset + 499),
        ),
        supabase.from('stair_types').select('id,name').order('name'),
        supabase.from('stair_sizes').select('id,label,meters').order('meters'),
        supabase
          .from('materials')
          .select('id,name,unit,description')
          .order('name'),
      ]);
      if (
        [
          clientResult,
          budgetResult,
          typeResult,
          sizeResult,
          materialResult,
        ].some((r) => r.error)
      )
        setNotice(
          'Falha ao carregar os cadastros. Atualize a página e confira a conexão.',
        );
      if (!clientResult.error) setClients(clientResult.data ?? []);
      if (!budgetResult.error)
        setBudgets(
          (budgetResult.data ?? []).map((row) => ({
            ...row,
            clients: Array.isArray(row.clients)
              ? row.clients
              : row.clients
                ? [row.clients]
                : [],
            stair_types: Array.isArray(row.stair_types)
              ? row.stair_types
              : row.stair_types
                ? [row.stair_types]
                : [],
            stair_sizes: Array.isArray(row.stair_sizes)
              ? row.stair_sizes
              : row.stair_sizes
                ? [row.stair_sizes]
                : [],
          })) as Budget[],
        );
      if (!typeResult.error) setStairTypes(typeResult.data ?? []);
      if (!sizeResult.error) setSizes(sizeResult.data ?? []);
      if (!materialResult.error) setMaterials(materialResult.data ?? []);
    },
    [setClients, setBudgets, setStairTypes, setSizes, setMaterials],
  );
  useEffect(() => {
    if (session) void loadData();
  }, [session, loadData]);
  useEffect(() => {
    const warn = () =>
      setNotice(
        'Não foi possível salvar no navegador. Verifique o espaço disponível.',
      );
    window.addEventListener('preview-storage-error', warn);
    return () => window.removeEventListener('preview-storage-error', warn);
  }, []);

  const ledger = useLedger(session?.user.id, preview ? sample : undefined);
  const schedule = useSchedule(session?.user.id, demoMode, clients, budgets);
  const [origin, fromVisit] = useState<Visit | null>(null);
  if (!authReady)
    return (
      <div className="splash">
        <Building2 size={32} />
        <span>Escadas Gomes</span>
      </div>
    );
  if (!session && !demoMode) return <AuthScreen />;

  const filteredBudgets = budgets.filter((budget) => {
    const term = search.toLowerCase();
    return (
      quoteCode(budget.quote_number).includes(term) ||
      clientName(budget).toLowerCase().includes(term) ||
      String(budget.total).includes(term) ||
      stairName(budget).toLowerCase().includes(term) ||
      sizeLabel(budget).toLowerCase().includes(term)
    );
  });
  const totalQuoted = budgets.reduce(
    (sum, budget) => sum + Number(budget.total),
    0,
  );
  const approved = budgets.filter(
    (budget) => budget.status === 'aprovado',
  ).length;

  const openCatalog = (kind: CatalogKind) => {
    setCatalogKind(kind);
    setEditingCatalogItem(null);
    setModal('catalog');
  };

  const recentBudgets = budgets.slice(0, 3);
  const birthdayClients = clients.filter(
    (c) => c.person_type === 'fisica' && isBirthdayThisWeek(c.birth_date),
  );
  const notifications: {
    id: string;
    title: string;
    text: string;
    icon: React.ReactNode;
    tone: string;
  }[] = [
    ...schedule.reminders.map((e) => ({
      id: e.id,
      title: kinds[e.kind] + ' · ' + schedule.name(e),
      text: visitDates(e) + ' · ' + visitTime(e),
      icon: <CalendarDays size={16} />,
      tone: 'red',
    })),
    ...recentBudgets.map((b) => ({
      id: `budget-${b.id}`,
      title: `Orçamento #${quoteCode(b.quote_number)}`,
      text: `${clientName(b)} · ${money(Number(b.total))} · ${b.status === 'aprovado' ? 'Aprovado' : b.status === 'recusado' ? 'Recusado' : 'Pendente'}`,
      icon: <FileText size={16} />,
      tone:
        b.status === 'aprovado'
          ? 'positive'
          : b.status === 'recusado'
            ? 'negative'
            : 'neutral',
    })),
    ...birthdayClients.slice(0, 2).map((c) => ({
      id: `bday-${c.id}`,
      title: `Aniversário próximo`,
      text: `${c.name} faz aniversário ${daysUntilBirthday(c.birth_date) === 0 ? 'hoje!' : daysUntilBirthday(c.birth_date) === 1 ? 'amanhã' : `em ${daysUntilBirthday(c.birth_date)} dias`}`,
      icon: <Cake size={16} />,
      tone: 'highlight',
    })),
  ].slice(0, 5);

  // --- Demo-mode CRUD helpers ---
  const demoSaveClient = (data: Record<string, string>) => {
    const newClient: Client = {
      created_at: new Date().toISOString(),
      id: uid(),
      name: data.name,
      person_type: (data.person_type as 'fisica' | 'juridica') ?? 'fisica',
      cpf_cnpj: data.cpf_cnpj ?? '',
      city: data.city ?? '',
      rg: data.rg,
      sex: (data.sex as Sex) ?? '',
      phone: data.phone,
      birth_date: data.birth_date || null,
      street: data.street,
      number: data.number,
      neighborhood: data.neighborhood,
      state: data.state,
      postal_code: data.postal_code,
    };
    setClients((prev) => [...prev, newClient]);
    return Promise.resolve();
  };
  const demoUpdateClient = (id: string, data: Record<string, string>) => {
    setClients((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              name: data.name,
              person_type:
                (data.person_type as 'fisica' | 'juridica') ?? 'fisica',
              cpf_cnpj: data.cpf_cnpj ?? '',
              city: data.city ?? '',
              rg: data.rg,
              sex: (data.sex as Sex) ?? '',
              phone: data.phone,
              birth_date: data.birth_date || null,
              street: data.street,
              number: data.number,
              neighborhood: data.neighborhood,
              state: data.state,
              postal_code: data.postal_code,
            }
          : c,
      ),
    );
    return Promise.resolve();
  };
  const demoDeleteClient = (id: string) => {
    setClients((prev) => prev.filter((c) => c.id !== id));
    return Promise.resolve();
  };

  const demoSaveCatalogItem = (
    kind: CatalogKind,
    payload: Record<string, unknown>,
  ) => {
    const item: CatalogItem = { id: uid(), ...payload } as CatalogItem;
    if (kind === 'stair_types') setStairTypes((prev) => [...prev, item]);
    if (kind === 'stair_sizes') setSizes((prev) => [...prev, item]);
    if (kind === 'materials') setMaterials((prev) => [...prev, item]);
    return Promise.resolve();
  };
  const demoUpdateCatalogItem = (
    kind: CatalogKind,
    id: string,
    payload: Record<string, unknown>,
  ) => {
    if (kind === 'stair_types')
      setStairTypes((prev) =>
        prev.map((i) =>
          i.id === id ? ({ ...i, ...payload } as CatalogItem) : i,
        ),
      );
    if (kind === 'stair_sizes')
      setSizes((prev) =>
        prev.map((i) =>
          i.id === id ? ({ ...i, ...payload } as CatalogItem) : i,
        ),
      );
    if (kind === 'materials')
      setMaterials((prev) =>
        prev.map((i) =>
          i.id === id ? ({ ...i, ...payload } as CatalogItem) : i,
        ),
      );
    return Promise.resolve();
  };
  const demoDeleteCatalogItem = (kind: CatalogKind, id: string) => {
    if (kind === 'stair_types')
      setStairTypes((prev) => prev.filter((i) => i.id !== id));
    if (kind === 'stair_sizes')
      setSizes((prev) => prev.filter((i) => i.id !== id));
    if (kind === 'materials')
      setMaterials((prev) => prev.filter((i) => i.id !== id));
    return Promise.resolve();
  };

  const demoSaveBudget = (
    data: Terms &
      Referral & {
        client_id: string;
        stair_type_id: string | null;
        stair_size_id: string | null;
        total: number;
        lines: BudgetLine[];
      },
  ) => {
    const number =
      budgets.reduce((max, b) => Math.max(max, b.quote_number), 0) + 1;
    const client = clients.find((c) => c.id === data.client_id);
    const type = stairTypes.find((t) => t.id === data.stair_type_id);
    const size = sizes.find((s) => s.id === data.stair_size_id);
    const newBudget: Budget = {
      id: uid(),
      quote_number: number,
      total: data.total,
      status: 'pendente',
      created_at: new Date().toISOString(),
      clients: client ? [{ name: client.name }] : null,
      stair_types: type ? [{ name: type.name ?? '' }] : null,
      stair_sizes: size ? [{ label: size.label ?? '' }] : null,
      validity_days: data.validity_days,
      same_address: data.same_address,
      job_address: data.job_address,
      ...initial(data),
      budget_items: data.lines,
      client_id: data.client_id,
      stair_type_id: data.stair_type_id,
      stair_size_id: data.stair_size_id,
    };
    setBudgets((prev) => [newBudget, ...prev]);
    return Promise.resolve();
  };
  const demoUpdateBudget = (
    id: string,
    data: Terms &
      Referral & {
        client_id: string;
        stair_type_id: string | null;
        stair_size_id: string | null;
        total: number;
        lines: BudgetLine[];
      },
  ) => {
    const client = clients.find((c) => c.id === data.client_id);
    const type = stairTypes.find((t) => t.id === data.stair_type_id);
    const size = sizes.find((s) => s.id === data.stair_size_id);
    setBudgets((prev) =>
      prev.map((b) =>
        b.id === id
          ? {
              ...b,
              received:
                b.received &&
                b.total === data.total &&
                b.client_id === data.client_id &&
                b.rate === data.rate &&
                b.fixed === data.fixed &&
                b.partner_id === data.partner_id,
              client_id: data.client_id,
              stair_type_id: data.stair_type_id,
              stair_size_id: data.stair_size_id,
              total: data.total,
              clients: client ? [{ name: client.name }] : null,
              stair_types: type ? [{ name: type.name ?? '' }] : null,
              stair_sizes: size ? [{ label: size.label ?? '' }] : null,
              validity_days: data.validity_days,
              same_address: data.same_address,
              job_address: data.job_address,
              ...initial(data),
              budget_items: data.lines,
            }
          : b,
      ),
    );
    return Promise.resolve();
  };
  const demoDeleteBudget = (id: string) => {
    setBudgets((prev) => prev.filter((b) => b.id !== id));
    return Promise.resolve();
  };
  const demoUpdateBudgetStatus = (id: string, status: string) => {
    setBudgets((prev) =>
      prev.map((b) =>
        b.id === id
          ? { ...b, status, received: b.status === status && b.received }
          : b,
      ),
    );
    return Promise.resolve();
  };

  // --- Delete handlers (shared) ---
  async function deleteClient(id: string) {
    if (schedule.sorted.some((e) => e.client_id === id)) {
      showNotice('Existe um compromisso vinculado. Verifique a agenda.');
      return;
    }
    if (
      budgets.some((b) => b.client_id === id) ||
      ledger.partners.some((x) => x.client_id === id)
    )
      return showNotice(
        'Existe um vínculo. Inative o cliente para manter o histórico.',
      );
    if (
      !confirm(
        'Excluir o cliente “' + clients.find((c) => c.id === id)?.name + '”?',
      )
    )
      return;
    if (demoMode) {
      await demoDeleteClient(id);
      showNotice('Cliente excluído.');
      return;
    }
    const { error } = await supabase.from('clients').delete().eq('id', id);
    if (error)
      return showNotice(
        'Não foi possível excluir o cliente. Verifique os vínculos.',
      );
    if (!error) {
      await loadData();
      showNotice('Cliente excluído.');
    }
  }
  async function deleteBudget(id: string) {
    if (ledger.isPaid(id)) return showNotice('Orçamento com comissão paga.');
    if (schedule.sorted.some((e) => e.budget_id === id)) {
      showNotice('Existe um compromisso vinculado. Verifique a agenda.');
      return;
    }
    if (!window.confirm('Tem certeza que deseja excluir este orçamento?'))
      return;
    if (demoMode) {
      await demoDeleteBudget(id);
      showNotice('Orçamento excluído.');
      return;
    }
    const { error } = await supabase.from('budgets').delete().eq('id', id);
    if (!error) {
      await loadData();
      showNotice('Orçamento excluído.');
    }
  }
  async function deleteCatalogItem(kind: CatalogKind, id: string) {
    if (
      kits.groups.some(
        (g) =>
          g.stair_size_id === id ||
          g.stair_type_id === id ||
          g.items.some((i) => i.material_id === id),
      )
    ) {
      showNotice('Remova este item dos grupos antes de excluir.');
      return;
    }
    if (
      budgets.some(
        (b) =>
          b.stair_size_id === id ||
          b.stair_type_id === id ||
          b.budget_items?.some((i) => i.material_id === id),
      )
    )
      return showNotice('Existe um orçamento vinculado. Inative o cadastro.');
    const old = [...materials, ...sizes, ...stairTypes].find(
      (x) => x.id === id,
    );
    if (!confirm('Excluir “' + (old?.name || old?.label) + '”?')) return;
    if (demoMode) {
      await demoDeleteCatalogItem(kind, id);
      showNotice('Item excluído.');
      return;
    }
    const { error } = await supabase.from(kind).delete().eq('id', id);
    if (error)
      return showNotice('Não foi possível excluir. Verifique os vínculos.');
    if (!error) {
      await loadData();
      showNotice('Item excluído.');
    }
  }

  // --- Edit openers ---
  const openEditClient = (client: Client) => {
    setEditingClient(client);
    setModal('client');
  };
  const openEditBudget = (budget: Budget) => {
    setEditingBudget(budget);
    setModal('budget');
  };
  const openEditCatalogItem = (kind: CatalogKind, item: CatalogItem) => {
    setCatalogKind(kind);
    setEditingCatalogItem(item);
    setModal('catalog');
  };

  const closeModal = () => {
    fromVisit(null);
    setModal(null);
    setEditingClient(null);
    setEditingBudget(null);
    setViewingBudget(null);
    setEditingCatalogItem(null);
  };

  return (
    <Registry.Provider value={records}>
      <FormGuard />
      <Referrals.Provider
        value={{
          f: ledger,
          clients,
          budgets,
          demo: demoMode,
          confirm: (id) =>
            setBudgets((old) =>
              old.map((q) => (q.id === id ? { ...q, received: true } : q)),
            ),
        }}
      >
        <div className="app-shell">
          <aside className="sidebar">
            <div className="brand">
              <span className="brand-mark logo-mark">
                <img src="/assets/icons/image.png" alt="Logo Gomes" />
              </span>
              <span>
                <strong>Escadas Gomes</strong>
                <small>Controle de obras</small>
              </span>
            </div>
            <nav className="main-nav">
              <NavItem
                icon={<LayoutDashboard size={18} />}
                label="Dashboard"
                active={view === 'dashboard'}
                onClick={() => setView('dashboard')}
              />
              <NavItem
                icon={<Users size={18} />}
                label="Clientes"
                active={view === 'clients'}
                onClick={() => setView('clients')}
              />
              <NavItem
                icon={<FileText size={18} />}
                label="Orçamentos"
                active={view === 'budgets'}
                onClick={() => setView('budgets')}
              />
              <NavItem
                icon={<CalendarDays size={18} />}
                label="Agenda"
                active={view === 'agenda'}
                onClick={() => setView('agenda')}
              />
              <NavItem
                icon={<CircleDollarSign size={18} />}
                label="Financeiro"
                active={view === 'finance'}
                onClick={() => setView('finance')}
              />
            </nav>
            <div className="sidebar-bottom">
              <NavItem
                icon={<Settings size={18} />}
                label="Configurações"
                active={view === 'settings'}
                onClick={() => setView('settings')}
              />
              <button
                className="logout"
                onClick={() => {
                  if (demoMode) resetPreview();
                  else void supabase.auth.signOut({ scope: 'local' });
                }}
              >
                <LogOut size={17} /> {demoMode ? 'Restaurar exemplos' : 'Sair'}
              </button>
            </div>
          </aside>
          <main className="main-content">
            <header className="topbar">
              {(development || preview) && (
                <strong className="dev-tag" title="Ambiente de desenvolvimento">
                  DEV · Desenvolvimento
                </strong>
              )}
              <div className="mobile-title">
                <strong>{pageTitle(view)}</strong>
              </div>
              <div className="topbar-actions">
                <div className="topbar-dropdown-wrap">
                  <button
                    className="icon-button"
                    title="Notificações"
                    onClick={() => {
                      setNotifOpen(!notifOpen);
                      setUserMenuOpen(false);
                    }}
                  >
                    <Bell size={18} />
                    {notifications.length > 0 && (
                      <span className="notif-badge">
                        {notifications.length}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <div
                      className="dropdown-panel"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="dropdown-header">
                        <strong>Notificações recentes</strong>
                        <button
                          className="dropdown-close"
                          onClick={() => setNotifOpen(false)}
                        >
                          <X size={15} />
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <p className="dropdown-empty">
                          Nenhuma notificação no momento.
                        </p>
                      ) : (
                        <div className="notif-list">
                          {notifications.map((n) => (
                            <div key={n.id} className={`notif-item ${n.tone}`}>
                              <span className="notif-icon">
                                {n.icon}
                                <span className="notif-dot" />
                              </span>
                              <div>
                                <strong>{n.title}</strong>
                                <small>{n.text}</small>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="topbar-dropdown-wrap">
                  <button
                    className="user-chip"
                    onClick={() => {
                      setUserMenuOpen(!userMenuOpen);
                      setNotifOpen(false);
                    }}
                  >
                    <span className="avatar">
                      {(session?.user.email?.[0] ?? 'E').toUpperCase()}
                    </span>
                    <span className="user-info">
                      <strong>
                        {session?.user.email?.split('@')[0] ?? 'escadasgomes'}
                      </strong>
                      <small>Administrador</small>
                    </span>
                    <ChevronDown size={16} />
                  </button>
                  {userMenuOpen && (
                    <div
                      className="dropdown-panel user-menu"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="dropdown-user-info">
                        <span className="avatar large">
                          {(session?.user.email?.[0] ?? 'E').toUpperCase()}
                        </span>
                        <div>
                          <strong>
                            {session?.user.email?.split('@')[0] ??
                              'escadasgomes'}
                          </strong>
                          <small>{session?.user.email ?? ''}</small>
                        </div>
                      </div>
                      <button
                        className="dropdown-item"
                        onClick={() => {
                          setView('settings');
                          setUserMenuOpen(false);
                        }}
                      >
                        <Settings size={16} /> Configurações
                      </button>
                      <button
                        className="dropdown-item danger"
                        onClick={() => {
                          setUserMenuOpen(false);
                          if (demoMode) resetPreview();
                          else void supabase.auth.signOut({ scope: 'local' });
                        }}
                      >
                        <LogOut size={16} />{' '}
                        {demoMode ? 'Restaurar exemplos' : 'Sair da conta'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>
            <div className="page-container">
              {schedule.loadError && (
                <p className="ag-alert">
                  Não foi possível carregar a agenda. Confira a conexão e a
                  migração.
                </p>
              )}
              {schedule.reminders.map((e) => (
                <button
                  key={e.id}
                  className="ag-alert"
                  onClick={() => schedule.inspect(e)}
                >
                  <Bell size={16} />
                  {schedule.name(e)} · {kinds[e.kind]} ·{' '}
                  {displayDay(e.first_day)} às {startTime(e)}
                </button>
              ))}
              {view === 'agenda' && <Agenda s={schedule} />}
              {view === 'dashboard' && (
                <Dashboard
                  s={schedule}
                  newQuote={() => {
                    setView('budgets');
                    setModal('budget');
                  }}
                  clients={clients}
                  budgets={budgets}
                  totalQuoted={totalQuoted}
                  approved={approved}
                  onNavigate={setView}
                />
              )}
              {view === 'clients' && (
                <ClientsPage
                  budgets={budgets}
                  clients={clients}
                  search={search}
                  setSearch={setSearch}
                  onNew={() => {
                    setEditingClient(null);
                    setModal('client');
                  }}
                  onEdit={openEditClient}
                  onDelete={deleteClient}
                />
              )}
              {view === 'budgets' && (
                <BudgetsPage
                  schedule={schedule}
                  budgets={filteredBudgets}
                  search={search}
                  setSearch={setSearch}
                  onNew={() => {
                    setEditingBudget(null);
                    setModal('budget');
                  }}
                  onEdit={openEditBudget}
                  onView={(budget) => {
                    setViewingBudget(budget);
                    setModal('budgetDetail');
                  }}
                  onDelete={deleteBudget}
                  onRefresh={loadData}
                  showNotice={showNotice}
                  demoMode={demoMode}
                  demoUpdateBudgetStatus={demoUpdateBudgetStatus}
                  clients={clients}
                  materials={materials}
                  stairTypes={stairTypes}
                  sizes={sizes}
                />
              )}
              {view === 'finance' && <Finance f={ledger} demo={demoMode} />}
              {view === 'settings' && (
                <SettingsPage
                  email={session?.user.email || ''}
                  userId={session?.user.id}
                  days={days}
                  saveDays={saveDays}
                  kits={kits}
                  onOpenCatalog={openCatalog}
                  onEditCatalogItem={openEditCatalogItem}
                  onDeleteCatalogItem={deleteCatalogItem}
                  showNotice={showNotice}
                  demoMode={demoMode}
                  stairTypes={stairTypes}
                  sizes={sizes}
                  materials={materials}
                  ledger={ledger}
                />
              )}
            </div>
          </main>
          <ScheduleOverlay
            s={schedule}
            see={(b) => {
              setViewingBudget(b);
              setModal('budgetDetail');
            }}
            create={(e) => {
              fromVisit(e);
              setView('budgets');
              setModal('budget');
            }}
          />
          <MobileNav view={view} onChange={setView} />
          {modal === 'client' && (
            <ClientModal
              existing={clients}
              refresh={() => {
                if (!demoMode) void loadData();
              }}
              editing={editingClient}
              onClose={closeModal}
              onSaved={() => {
                closeModal();
                if (!demoMode) void loadData();
                showNotice(
                  editingClient?.id
                    ? 'Cliente atualizado com sucesso.'
                    : 'Cliente cadastrado com sucesso.',
                );
              }}
              demoMode={demoMode}
              demoSave={demoSaveClient}
              demoUpdate={demoUpdateClient}
            />
          )}
          {modal === 'budget' && (
            <BudgetModal
              origin={origin}
              days={days}
              budgets={budgets}
              kits={kits}
              editing={editingBudget}
              clients={clients}
              stairTypes={stairTypes}
              sizes={sizes}
              materials={materials}
              onClose={closeModal}
              onSaved={() => {
                closeModal();
                if (!demoMode) void loadData();
                showNotice(
                  editingBudget
                    ? 'Orçamento atualizado com sucesso.'
                    : 'Orçamento salvo com sucesso.',
                );
              }}
              demoMode={demoMode}
              demoSave={demoSaveBudget}
              demoUpdate={demoUpdateBudget}
            />
          )}
          {modal === 'budgetDetail' && viewingBudget && (
            <BudgetDetailModal
              budgets={budgets}
              budget={viewingBudget}
              clients={clients}
              materials={materials}
              onClose={closeModal}
              onPrint={(b) => printBudgetPDF(b, clients, materials)}
            />
          )}
          {modal === 'catalog' && (
            <CatalogModal
              kind={catalogKind}
              existing={materials}
              refresh={() => {
                if (!demoMode) void loadData();
              }}
              editing={editingCatalogItem}
              onClose={closeModal}
              onSaved={() => {
                closeModal();
                if (!demoMode) void loadData();
                showNotice(
                  editingCatalogItem?.id
                    ? 'Cadastro atualizado com sucesso.'
                    : 'Cadastro salvo com sucesso.',
                );
              }}
              demoMode={demoMode}
              demoSave={demoSaveCatalogItem}
              demoUpdate={demoUpdateCatalogItem}
            />
          )}
          {notice && (
            <div
              role="status"
              className={
                'toast ' +
                (/falha|não |existe|inative|remova|indisponível/i.test(notice)
                  ? 'warn'
                  : '')
              }
            >
              <Check size={17} /> {notice}
            </div>
          )}
        </div>
      </Referrals.Provider>
    </Registry.Provider>
  );
}

function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) setError('E-mail ou senha incorretos.');
    setBusy(false);
  }
  return (
    <div className="auth-screen">
      <div className="auth-art">
        <div className="art-grid" />
        <div className="auth-art-content">
          <span className="brand-mark large">
            <Building2 size={28} />
          </span>
          <p>
            Precisão em cada degrau.
            <br />
            <strong>Excelência em cada obra.</strong>
          </p>
          <div className="art-line" />
        </div>
      </div>
      <div className="auth-panel">
        <div className="auth-card">
          {development && (
            <strong className="dev-tag">DEV · Desenvolvimento</strong>
          )}
          <div className="auth-logo">
            <span className="brand-mark logo-mark">
              <img src="/assets/icons/image.png" alt="Logo Gomes" />
            </span>
            <div>
              <strong>Escadas Gomes</strong>
              <small>Controle de obras</small>
            </div>
          </div>
          <div className="auth-heading">
            <p className="eyebrow">Bem-vindo de volta</p>
            <h1>Acesse sua conta</h1>
            <p>Gerencie clientes, propostas e resultados em um só lugar.</p>
          </div>
          <form onSubmit={submit}>
            <label>
              E-mail
              <input
                type="email"
                placeholder="seu@email.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label>
              Senha
              <input
                type="password"
                placeholder="Sua senha"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={6}
                required
              />
            </label>
            {error && <div className="form-feedback">{error}</div>}
            <button className="primary-button full" disabled={busy}>
              {busy ? 'Aguarde...' : 'Entrar'} <ChevronRight size={17} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function NavItem({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}>
      {icon}
      <span>{label}</span>
      {active && <span className="nav-dot" />}
    </button>
  );
}
function MobileNav({
  view,
  onChange,
}: {
  view: View;
  onChange: (view: View) => void;
}) {
  const items: { view: View; label: string; icon: React.ReactNode }[] = [
    { view: 'dashboard', label: 'Início', icon: <LayoutDashboard size={19} /> },
    { view: 'clients', label: 'Clientes', icon: <Users size={19} /> },
    { view: 'budgets', label: 'Orçamentos', icon: <FileText size={19} /> },
    { view: 'agenda', label: 'Agenda', icon: <CalendarDays size={19} /> },
    {
      view: 'finance',
      label: 'Financeiro',
      icon: <CircleDollarSign size={19} />,
    },
    { view: 'settings', label: 'Configurações', icon: <Settings size={19} /> },
  ];
  return (
    <nav className="mobile-nav" aria-label="Navegação principal">
      {items.map((item) => (
        <button
          key={item.view}
          className={view === item.view ? 'active' : ''}
          onClick={() => onChange(item.view)}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
function pageTitle(view: View) {
  return {
    dashboard: 'Dashboard',
    clients: 'Clientes',
    budgets: 'Orçamentos',
    agenda: 'Agenda',
    finance: 'Financeiro',
    settings: 'Configurações',
  }[view];
}

function Dashboard({
  s,
  newQuote,
  clients,
  budgets,
  totalQuoted,
  approved,
  onNavigate,
}: {
  s: Schedule;
  newQuote: () => void;
  clients: Client[];
  budgets: Budget[];
  totalQuoted: number;
  approved: number;
  onNavigate: (view: View) => void;
}) {
  return (
    <>
      <PageIntro
        eyebrow="Visão geral"
        title="Painel da Escadas Gomes"
        description="Compromissos, obras e propostas comerciais."
        action={
          <div className="kit-actions">
            <button className="outline-button" onClick={newQuote}>
              Novo orçamento
            </button>
            <button
              className="primary-button"
              onClick={() => s.open(newVisit(s.today))}
            >
              <Plus size={16} /> Novo agendamento
            </button>
          </div>
        }
      />
      <div className="metric-grid">
        <Metric
          icon={<Users />}
          label="Clientes cadastrados"
          value={String(clients.length).padStart(2, '0')}
          trend="Base ativa"
        />
        <Metric
          icon={<FileText />}
          label="Orçamentos enviados"
          value={String(budgets.length).padStart(2, '0')}
          trend={`${approved} aprovados`}
          accent
        />
        <Metric
          icon={<CircleDollarSign />}
          label="Valor em propostas"
          value={money(totalQuoted)}
          trend="Total acumulado"
        />
      </div>
      <DiaryHome s={s} go={() => onNavigate('agenda')} />
      <div>
        <section className="surface-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Acompanhe de perto</p>
              <h2>
                Orçamentos recentes <small>({budgets.length})</small>
              </h2>
            </div>
            <button
              className="text-button"
              onClick={() => onNavigate('budgets')}
            >
              Ver todos <ChevronRight size={15} />
            </button>
          </div>
          {budgets.length === 0 ? (
            <EmptyState
              icon={<FileText />}
              title="Nenhum orçamento ainda"
              text="Comece cadastrando sua primeira proposta."
            />
          ) : (
            <BudgetRows budgets={budgets.slice(0, 5)} />
          )}
        </section>
      </div>
    </>
  );
}
function Metric({
  icon,
  label,
  value,
  trend,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  trend: string;
  accent?: boolean;
}) {
  return (
    <div className={`metric-card ${accent ? 'accent' : ''}`}>
      <div className="metric-top">
        <span className="metric-icon">{icon}</span>
        <span className="metric-trend">{trend}</span>
      </div>
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  );
}
function PageIntro({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-intro">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

type SortDir = 'asc' | 'desc';
function SortHeader({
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
function useSort(initialCol: string, initialDir: SortDir = 'asc') {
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
const relationshipLabels = {
  new: 'Novo',
  pending: 'Em negociação',
  won: 'Cliente',
  repeat: 'Recorrente',
  lost: 'Sem conversão',
};

function ClientsPage({
  budgets,
  clients,
  search,
  setSearch,
  onNew,
  onEdit,
  onDelete,
}: {
  budgets: Budget[];
  clients: Client[];
  search: string;
  setSearch: (value: string) => void;
  onNew: () => void;
  onEdit: (client: Client) => void;
  onDelete: (id: string) => void;
}) {
  const [typeFilter, setTypeFilter] = useState('todos');
  const [sexFilter, setSexFilter] = useState('todos');
  const [cityFilter, setCityFilter] = useState('todos');
  const [neighborhoodFilter, setNeighborhoodFilter] = useState('todos');
  const [ufFilter, setUfFilter] = useState('todos');
  const { sortCol, sortDir, toggle } = useSort('name');
  const [relationship, setRelationship] = useState('all');
  const history = useMemo(() => {
    const records = new Map<string, { approved: number; pending: boolean }>();
    for (const budget of budgets) {
      if (!budget.client_id) continue;
      const item = records.get(budget.client_id) ?? {
        approved: 0,
        pending: false,
      };
      if (budget.status === 'aprovado') item.approved++;
      else if (budget.status !== 'recusado') item.pending = true;
      records.set(budget.client_id, item);
    }
    return records;
  }, [budgets]);
  function classify(id: string) {
    const record = history.get(id);
    if (!record) return 'new';
    if (record.approved > 1) return 'repeat';
    if (record.approved === 1) return 'won';
    return record.pending ? 'pending' : 'lost';
  }
  function badge(id: string) {
    const kind = classify(id);
    const count = history.get(id)?.approved;
    return (
      <span className={'rel-pill rel-' + kind}>
        {relationshipLabels[kind]}
        {kind === 'repeat' && ' · ' + count + ' aprovações'}
      </span>
    );
  }
  const cities = Array.from(
    new Set(clients.map((c) => c.city).filter(Boolean)),
  ).sort();
  const neighborhoods = Array.from(
    new Set(clients.map((c) => c.neighborhood).filter(Boolean)),
  ).sort();
  const ufs = Array.from(
    new Set(clients.map((c) => c.state).filter(Boolean)),
  ).sort();
  const matching = clients.filter((client) => {
    const term = search.toLowerCase();
    const matchesSearch =
      client.name.toLowerCase().includes(term) ||
      (client.cpf_cnpj ?? '').toLowerCase().includes(term) ||
      (client.rg ?? '').toLowerCase().includes(term) ||
      (client.city ?? '').toLowerCase().includes(term) ||
      (client.phone ?? '').toLowerCase().includes(term);
    const matchesType =
      typeFilter === 'todos' || client.person_type === typeFilter;
    const matchesSex =
      sexFilter === 'todos' || (client.sex ?? '') === sexFilter;
    const matchesCity = cityFilter === 'todos' || client.city === cityFilter;
    const matchesNeighborhood =
      neighborhoodFilter === 'todos' ||
      client.neighborhood === neighborhoodFilter;
    const matchesUf = ufFilter === 'todos' || client.state === ufFilter;
    return (
      matchesSearch &&
      matchesType &&
      matchesSex &&
      matchesCity &&
      matchesNeighborhood &&
      matchesUf
    );
  });
  const filtered = matching.filter(
    (c) => relationship === 'all' || classify(c.id) === relationship,
  );
  const cards = [
    ['all', 'Total de clientes'],
    ['new', 'Novos'],
    ['pending', 'Em negociação'],
    ['repeat', 'Recorrentes'],
  ];

  const birthdayClients = filtered
    .filter(
      (c) => c.person_type === 'fisica' && isBirthdayThisWeek(c.birth_date),
    )
    .sort(
      (a, b) =>
        (daysUntilBirthday(a.birth_date) ?? 99) -
        (daysUntilBirthday(b.birth_date) ?? 99),
    );
  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    if (sortCol === 'name') cmp = a.name.localeCompare(b.name, 'pt-BR');
    else if (sortCol === 'type')
      cmp = a.person_type.localeCompare(b.person_type);
    else if (sortCol === 'document')
      cmp = (a.cpf_cnpj || a.rg || '').localeCompare(
        b.cpf_cnpj || b.rg || '',
        'pt-BR',
      );
    else if (sortCol === 'city')
      cmp = (a.city ?? '').localeCompare(b.city ?? '', 'pt-BR');
    else if (sortCol === 'created_at')
      cmp = (a.created_at || '').localeCompare(b.created_at || '');
    else if (sortCol === 'age') {
      const ageA = calcAge(a.birth_date) ?? -1;
      const ageB = calcAge(b.birth_date) ?? -1;
      cmp = ageA - ageB;
    }
    return sortDir === 'asc' ? cmp : -cmp;
  });
  const pager = usePagination(sorted, 'clientes', [
    search,
    typeFilter,
    sexFilter,
    ufFilter,
    cityFilter,
    neighborhoodFilter,
    relationship,
    sortCol,
    sortDir,
  ]);
  const formatDoc = (client: Client) => {
    if (client.person_type === 'fisica')
      return [client.rg, client.cpf_cnpj].filter(Boolean).join(' · ') || '—';
    return client.cpf_cnpj || '—';
  };
  const whatsappUrl = (phone: string | undefined) => {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) return null;
    return `https://wa.me/55${digits}`;
  };
  const sexLabel = (sex: Sex) =>
    sex === 'masculino'
      ? 'M'
      : sex === 'feminino'
        ? 'F'
        : sex === 'outro'
          ? 'Outro'
          : '';
  return (
    <>
      <PageIntro
        eyebrow="Relacionamento"
        title="Clientes"
        description="Mantenha sua base organizada e pronta para novos projetos."
        action={
          <button className="primary-button" onClick={onNew}>
            <Plus size={17} /> Cadastrar cliente
          </button>
        }
      />
      <div className="rel-cards">
        {cards.map(([key, label]) => (
          <button
            type="button"
            key={key}
            className={'rel-' + key}
            aria-pressed={relationship === key}
            onClick={() => setRelationship(relationship === key ? 'all' : key)}
          >
            <span>{label}</span>
            <strong>
              {key === 'all'
                ? matching.length
                : matching.filter((c) => classify(c.id) === key).length}
            </strong>
          </button>
        ))}
      </div>
      {birthdayClients.length > 0 && (
        <div className="birthday-banner">
          <div className="birthday-banner-icon">
            <Cake size={20} />
          </div>
          <div className="birthday-banner-content">
            <strong>Aniversariantes da semana</strong>
            <div className="birthday-list">
              {birthdayClients.map((c) => {
                const d = daysUntilBirthday(c.birth_date);
                const wa = whatsappUrl(c.phone);
                return (
                  <span key={c.id} className="birthday-chip">
                    {c.name}{' '}
                    <small>
                      {formatBirthday(c.birth_date)}
                      {d === 0
                        ? ' · hoje!'
                        : d === 1
                          ? ' · amanhã'
                          : ` · em ${d} dias`}
                    </small>
                    {wa && (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="birthday-wa"
                      >
                        <MessageCircle size={13} />
                      </a>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <div className="surface-panel">
        <FilterBar
          search={search}
          setSearch={setSearch}
          placeholder="Pesquisar por nome, documento, telefone ou cidade..."
        >
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">Todos os tipos</option>
            <option value="fisica">Pessoa física</option>
            <option value="juridica">Pessoa jurídica</option>
          </select>
          <select
            aria-label="Relacionamento"
            className="filter-select"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
          >
            <option value="all">Relacionamento</option>
            {Object.entries(relationshipLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={sexFilter}
            onChange={(event) => setSexFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">Sexo</option>
            <option value="masculino">Masculino</option>
            <option value="feminino">Feminino</option>
            <option value="outro">Outro</option>
          </select>
          <select
            value={ufFilter}
            onChange={(event) => setUfFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">UF</option>
            {ufs.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </select>
          <select
            value={cityFilter}
            onChange={(event) => setCityFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">Cidade</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
          <select
            value={neighborhoodFilter}
            onChange={(event) => setNeighborhoodFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">Bairro</option>
            {neighborhoods.map((nb) => (
              <option key={nb} value={nb}>
                {nb}
              </option>
            ))}
          </select>
        </FilterBar>
        <div className="table-wrap" ref={pager.table}>
          <table className="clients-table">
            <thead>
              <tr>
                <SortHeader
                  label="Cliente"
                  column="name"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Tipo"
                  column="type"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Documento"
                  column="document"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Idade"
                  column="age"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Localização"
                  column="city"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Data de cadastro"
                  column="created_at"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {pager.items.map((client) => {
                const wa = whatsappUrl(client.phone);
                const age = calcAge(client.birth_date);
                return (
                  <tr key={client.id}>
                    <td>
                      <div className="person-cell">
                        <span className="person-avatar">
                          {client.name.slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <strong>{client.name}</strong>
                          {badge(client.id)}
                          {client.phone && <small>{client.phone}</small>}
                          {client.sex && (
                            <span className="sex-tag">
                              {sexLabel(client.sex)}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="soft-badge">
                        {client.person_type === 'fisica'
                          ? 'Pessoa física'
                          : 'Pessoa jurídica'}
                      </span>
                    </td>
                    <td>{formatDoc(client)}</td>
                    <td className="muted-cell">
                      {age != null ? `${age} anos` : '—'}
                    </td>
                    <td>
                      {client.city || '—'}
                      {client.state ? ' · ' + client.state : ''}
                      {client.neighborhood ? ` · ${client.neighborhood}` : ''}
                    </td>
                    <td className="muted-cell">
                      {client.created_at
                        ? displayDay(dayBR(client.created_at))
                        : '—'}
                    </td>
                    <td>
                      <div className="row-actions">
                        <ActionsBar
                          id={client.id}
                          name={client.name}
                          details={{
                            Tipo:
                              client.person_type === 'fisica'
                                ? 'Pessoa física'
                                : 'Pessoa jurídica',
                            Documento: formatDoc(client),
                            RG: client.rg,
                            Telefone: client.phone,
                            Nascimento: client.birth_date
                              ?.split('-')
                              .reverse()
                              .join('/'),
                            Sexo: client.sex && sexLabel(client.sex),
                            CEP: client.postal_code,
                            Endereço: [
                              client.street,
                              client.number,
                              client.neighborhood,
                              client.city,
                              client.state,
                            ]
                              .filter(Boolean)
                              .join(' · '),
                          }}
                          edit={() => onEdit(client)}
                          copy={() =>
                            onEdit({
                              ...client,
                              id: '',
                              name: copyName(client.name),
                              rg: '',
                              cpf_cnpj: '',
                            })
                          }
                          remove={() => onDelete(client.id)}
                        />

                        {wa ? (
                          <a
                            className="icon-button whatsapp-btn"
                            title="Chamar no WhatsApp"
                            href={wa}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <MessageCircle size={15} />
                          </a>
                        ) : (
                          <button
                            className="icon-button"
                            title="Sem telefone cadastrado"
                            disabled
                            onClick={(e) => e.stopPropagation()}
                          >
                            <MessageCircle size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {sorted.length === 0 && (
            <EmptyState
              icon={<Users />}
              title="Nenhum cliente encontrado"
              text={
                clients.length
                  ? 'Tente alterar os filtros ou a pesquisa.'
                  : 'Cadastre clientes para começar sua base.'
              }
            />
          )}
        </div>
        {pager.footer}
      </div>
    </>
  );
}
function FilterBar({
  search,
  setSearch,
  placeholder,
  children,
}: {
  search: string;
  setSearch: (value: string) => void;
  placeholder: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="toolbar filter-bar">
      <div className="search-box">
        <Search size={17} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={placeholder}
        />
      </div>
      <div className="filter-controls">{children}</div>
    </div>
  );
}
function BudgetRows({ budgets }: { budgets: Budget[] }) {
  return (
    <div className="budget-list">
      {budgets.map((budget) => (
        <div className="budget-row" key={budget.id}>
          <div className="quote-number">#{quoteCode(budget.quote_number)}</div>
          <div className="budget-client">
            <strong>{clientName(budget)}</strong>
            <small>
              {stairName(budget)} · {sizeLabel(budget)}
            </small>
          </div>
          <strong className="budget-total">
            {money(Number(budget.total))}
          </strong>
          <Status status={budget.status} />
        </div>
      ))}
    </div>
  );
}
function BudgetsPage({
  schedule,
  budgets,
  search,
  setSearch,
  onNew,
  onEdit,
  onView,
  onDelete,
  onRefresh,
  showNotice,
  demoMode,
  demoUpdateBudgetStatus,
  clients,
  materials,
  stairTypes,
  sizes,
}: {
  schedule: Schedule;
  budgets: Budget[];
  search: string;
  setSearch: (value: string) => void;
  onNew: () => void;
  onEdit: (budget: Budget) => void;
  onView: (budget: Budget) => void;
  onDelete: (id: string) => void;
  onRefresh: () => Promise<void>;
  showNotice: (text: string) => void;
  demoMode: boolean;
  demoUpdateBudgetStatus: (id: string, status: string) => Promise<void>;
  clients: Client[];
  materials: CatalogItem[];
  stairTypes: CatalogItem[];
  sizes: CatalogItem[];
}) {
  const [today, setToday] = useState(() => dayBR());
  useEffect(() => {
    const timer = window.setInterval(() => setToday(dayBR()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const [statusFilter, setStatusFilter] = useState('todos');
  const [typeFilter, setTypeFilter] = useState('todos');
  const [sizeFilter, setSizeFilter] = useState('todos');
  const { sortCol, sortDir, toggle } = useSort('created_at', 'desc');
  const locked = useContext(Referrals).f.isPaid;
  const updateStatus = async (id: string, status: string) => {
    if (locked(id)) return showNotice('Orçamento com comissão paga.');
    const offer = () => {
      const b = budgets.find((x) => x.id === id);
      if (b && status === 'aprovado') schedule.ask({ ...b, status });
      else showNotice('Status atualizado.');
    };
    if (demoMode) {
      await demoUpdateBudgetStatus(id, status);
      offer();
      return;
    }
    const { error } = await supabase
      .from('budgets')
      .update({ status })
      .eq('id', id);
    if (!error) {
      await onRefresh();
      offer();
    } else showNotice('Não foi possível alterar o status.');
  };
  const filtered = budgets.filter((budget) => {
    const matchesStatus =
      statusFilter === 'todos' || budget.status === statusFilter;
    const matchesType =
      typeFilter === 'todos' || budget.stair_type_id === typeFilter;
    const matchesSize =
      sizeFilter === 'todos' || budget.stair_size_id === sizeFilter;
    return matchesStatus && matchesType && matchesSize;
  });
  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    if (sortCol === 'number') cmp = a.quote_number - b.quote_number;
    else if (sortCol === 'client')
      cmp = clientName(a).localeCompare(clientName(b), 'pt-BR');
    else if (sortCol === 'type')
      cmp = stairName(a).localeCompare(stairName(b), 'pt-BR');
    else if (sortCol === 'size')
      cmp = sizeLabel(a).localeCompare(sizeLabel(b), 'pt-BR');
    else if (sortCol === 'created_at')
      cmp = a.created_at.localeCompare(b.created_at);
    else if (sortCol === 'total') cmp = Number(a.total) - Number(b.total);
    else if (sortCol === 'status') cmp = a.status.localeCompare(b.status);
    return sortDir === 'asc' ? cmp : -cmp;
  });
  const pager = usePagination(sorted, 'orçamentos', [
    search,
    typeFilter,
    statusFilter,
    sizeFilter,
    sortCol,
    sortDir,
  ]);
  return (
    <>
      <PageIntro
        eyebrow="Propostas comerciais"
        title="Orçamentos"
        description="Crie propostas detalhadas e acompanhe cada oportunidade."
        action={
          <button className="primary-button" onClick={onNew}>
            <Plus size={17} /> Novo orçamento
          </button>
        }
      />
      <div className="surface-panel">
        <FilterBar
          search={search}
          setSearch={setSearch}
          placeholder="Buscar por número, cliente, valor, tipo ou tamanho..."
        >
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">Todos os status</option>
            <option value="pendente">Pendente</option>
            <option value="aprovado">Aprovado</option>
            <option value="recusado">Recusado</option>
          </select>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">Todos os tipos</option>
            {stairTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
          <select
            value={sizeFilter}
            onChange={(event) => setSizeFilter(event.target.value)}
            className="filter-select"
          >
            <option value="todos">Todos os tamanhos</option>
            {sizes.map((size) => (
              <option key={size.id} value={size.id}>
                {size.label}
              </option>
            ))}
          </select>
        </FilterBar>
        <div className="table-wrap" ref={pager.table}>
          <table className="budget-table-grid">
            <thead>
              <tr>
                <SortHeader
                  label="Nº"
                  column="number"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Cliente"
                  column="client"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Tipo de escada"
                  column="type"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Tamanho"
                  column="size"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Data"
                  column="created_at"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Valor"
                  column="total"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <SortHeader
                  label="Status"
                  column="status"
                  sortCol={sortCol}
                  sortDir={sortDir}
                  onSort={toggle}
                />
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {pager.items.map((budget) => (
                <tr key={budget.id}>
                  <td>
                    <strong className="quote-cell">
                      #{quoteCode(budget.quote_number)}
                    </strong>
                  </td>
                  <td>
                    <strong>{clientName(budget)}</strong>
                    <small className="quote-location">
                      {clients.find((c) => c.id === budget.client_id)?.city}
                    </small>
                  </td>
                  <td>{stairName(budget)}</td>
                  <td>{sizeLabel(budget)}</td>
                  <td className="muted-cell">
                    {displayDay(dayBR(budget.created_at))}
                  </td>
                  <td>
                    <strong>{money(Number(budget.total))}</strong>
                  </td>
                  <td>
                    <select
                      value={budget.status}
                      onChange={(event) =>
                        void updateStatus(budget.id, event.target.value)
                      }
                      className="status-select"
                    >
                      <option value="pendente">Pendente</option>
                      <option value="aprovado">Aprovado</option>
                      <option value="recusado">Recusado</option>
                    </select>
                    <Deadline budget={budget} today={today} />
                  </td>
                  <td>
                    <div className="row-actions">
                      {' '}
                      {budget.status === 'aprovado' && (
                        <button
                          title="Agendar obra"
                          className="icon-button"
                          onClick={() => schedule.book(budget)}
                        >
                          <CalendarDays size={16} />
                        </button>
                      )}
                      <button
                        className="icon-button"
                        title="Visualizar"
                        onClick={() => onView(budget)}
                      >
                        <Eye size={16} />
                      </button>
                      <button
                        className="icon-button"
                        title="Editar"
                        onClick={() => onEdit(budget)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        className="icon-button"
                        title="Gerar PDF"
                        onClick={() =>
                          printBudgetPDF(budget, clients, materials)
                        }
                      >
                        <Download size={16} />
                      </button>
                      <button
                        className="icon-button danger"
                        title="Excluir"
                        onClick={() => onDelete(budget.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sorted.length === 0 && (
            <EmptyState
              icon={<FileText />}
              title="Nenhum orçamento encontrado"
              text="Ajuste os filtros ou crie sua primeira proposta."
            />
          )}
        </div>
        {pager.footer}
      </div>
    </>
  );
}
function Status({ status }: { status: string }) {
  return (
    <span className={`status ${status}`}>
      <span />
      {status === 'aprovado'
        ? 'Aprovado'
        : status === 'recusado'
          ? 'Recusado'
          : 'Pendente'}
    </span>
  );
}

// ---- Budget PDF / Print ----
function printBudgetPDF(
  budget: Budget,
  clients: Client[],
  materials: CatalogItem[],
) {
  const client = clients.find((c) => c.id === budget.client_id);
  const clientN = client?.name ?? clientName(budget);
  const clientAddress = addressOf(budget.job_address ?? client);
  const contact = [
    client &&
      (client.person_type === 'juridica' ? 'Pessoa jurídica' : 'Pessoa física'),
    client?.cpf_cnpj &&
      (client.person_type === 'juridica' ? 'CNPJ ' : 'CPF ') + client.cpf_cnpj,
    client?.phone && 'Telefone ' + client.phone,
  ]
    .filter(Boolean)
    .join('   ·   ');
  const docTitle =
    `${quoteCode(budget.quote_number)}-${clientN.replace(/[^a-zA-Z0-9À-ÿ]+/g, '-')}`.replace(
      /-+$/g,
      '',
    );
  const safeTitle = escapeHtml(docTitle);
  const printWindow = window.open('', '_blank', 'width=820,height=640');
  if (!printWindow) {
    alert('Permita pop-ups para gerar o PDF do orçamento.');
    return;
  }
  const dateStr = displayDay(dayBR(budget.created_at));
  const items = budget.budget_items ?? [];
  const itemsRows = items.length
    ? items
        .map((item) => {
          const mat = materials.find((m) => m.id === item.material_id);
          const desc = item.material_description ?? mat?.description ?? '';
          return `<tr><td><strong>${escapeHtml(item.material_name || mat?.name || '—')}</strong>${desc ? `<small>${escapeHtml(desc)}</small>` : ''}</td><td>${escapeHtml(Number(item.quantity).toLocaleString('pt-BR'))} ${escapeHtml(item.material_unit ?? mat?.unit ?? 'un')}</td></tr>`;
        })
        .join('')
    : `<tr><td colspan="2" style="text-align:center;color:#999;padding:14px">Nenhum material vinculado.</td></tr>`;
  printWindow.document.open();
  printWindow.document
    .write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${safeTitle}</title>
  <style>
    @page { size: A4; margin: 8mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'DM Sans','Segoe UI',Arial,sans-serif; color:#201f22; background:#fff; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .doc { border: 3px solid #b4232b; border-radius: 8px; padding: 20px 24px; }
    .doc-header { display:flex; justify-content:space-between; align-items:center; border-bottom: 2px solid #b4232b; padding-bottom: 14px; margin-bottom: 16px; }
    .brand { display:flex; align-items:center; gap:10px; }
    .brand-mark { width:38px; height:38px; border-radius:9px; background:#b4232b; color:#fff; display:grid; place-items:center; font-weight:800; font-size:16px; }
    .brand strong { font-size:15px; display:block; }
    .brand small { font-size:10px; color:#888; text-transform:uppercase; letter-spacing:.04em; }
    .meta { text-align:right; }
    .meta .num { font-size:22px; font-weight:800; color:#b4232b; line-height:1; }
    .meta small { font-size:10px; color:#888; display:block; margin-top:4px; }
    .sec { margin-bottom:14px; }
    .sec h2 { font-size:10px; text-transform:uppercase; letter-spacing:.1em; color:#b4232b; margin-bottom:7px; font-weight:700; }
    .info-row { display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-bottom:14px; }
    .info { border:1px solid #ebe9e7; border-radius:7px; padding:8px 11px; }
    .info small { font-size:9px; color:#999; text-transform:uppercase; letter-spacing:.05em; }
    .info strong { font-size:12px; display:block; margin-top:2px; }
    .client-box { background:#fbe9e8; border-radius:7px; padding:11px 14px; margin-bottom:14px; }
    .client-box strong { font-size:14px; display:block; }
    .client-box p { font-size:10px; color:#666; margin-top:3px; line-height:1.4; }
    .client-box .client-details { display:grid; grid-template-columns:1fr 2fr; gap:4px 14px; margin-top:7px; }
    .client-box .client-details span { font-size:10px; color:#555; }
    table { width:100%; border-collapse:collapse; }
    thead th { background:#b4232b; color:#fff; font-size:9px; text-transform:uppercase; letter-spacing:.06em; padding:8px 12px; text-align:left; font-weight:700; }
    thead th:last-child { text-align:center; width:100px; }
    tbody td { font-size:11px; padding:7px 12px; border-bottom:1px solid #ebe9e7; vertical-align:top; }
    tbody td strong { font-size:11.5px; display:block; }
    tbody td small { font-size:10px; color:#888; display:block; margin-top:2px; line-height:1.35; }
    tbody td:last-child { text-align:center; }
    .total-bar { display:flex; justify-content:space-between; align-items:center; background:#201f22; color:#fff; border-radius:8px; padding:10px 18px; margin-top:12px; }
    .total-bar small { font-size:10px; color:#ccc; text-transform:uppercase; letter-spacing:.06em; }
    .total-bar strong { font-size:20px; color:#fff; }
    .validity { margin-top:10px; padding:8px 14px; background:#f8f8f7; border-radius:6px; font-size:10px; color:#666; line-height:1.4; }
    .bottom { display:flex; justify-content:space-between; align-items:flex-end; margin-top:16px; }
    .sig { text-align:center; }
    .sig-line { border-top:1px solid #999; width:240px; padding-top:6px; font-size:10px; color:#777; }
    .foot { text-align:right; font-size:9px; color:#aaa; }
    @media print { .no-print { display:none; } }
    .doc{border:none;border-top:5px solid #b4232b;border-radius:0;padding:24px 16px;overflow-wrap:anywhere}
    .client-box{background:#faf7f6;border:1px solid #ece3df;padding:18px;line-height:1.55}
    .client-box strong{font-size:18px}
    .client-box h2{font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#9e232b;margin-bottom:5px}
    .client-box p{font-size:12px;color:#4b4446}
    .address{border-top:1px solid #e7ddda;margin-top:13px;padding-top:12px;font-size:14px;font-weight:600}
    tr,.client-box,.info-row,.bottom,.total-bar{break-inside:avoid}
    .info small,.meta small,.brand small,tbody td small{color:#61595a}
    .bottom{margin-top:42px}
  </style></head><body>
  <div class="doc">
    <div class="doc-header">
      <div class="brand"><div class="brand-mark">EG</div><div><strong>Escadas Gomes</strong><small>Proposta comercial</small></div></div>
      <div class="meta"><div class="num">#${quoteCode(budget.quote_number)}</div><small>Orçamento · ${escapeHtml(dateStr)}</small></div>
    </div>
    <section class="client-box">
      <h2>Dados do cliente</h2><strong>${escapeHtml(clientN)}</strong>
      ${contact ? '<p>' + escapeHtml(contact) + '</p>' : ''}
      <div class="address"><h2>Endereço da obra</h2>${escapeHtml(clientAddress || 'Endereço não informado')}</div>
    </section>
    <div class="info-row">
      <div class="info"><small>Tipo</small><strong>${escapeHtml(stairName(budget))}</strong></div>
      <div class="info"><small>Tamanho</small><strong>${escapeHtml(sizeLabel(budget))}</strong></div>
      <div class="info"><small>Válido até</small><strong>${displayDay(dueOf(budget))}</strong></div>
    </div>
    <div class="sec"><h2>Materiais</h2><table><thead><tr><th>Descrição</th><th>Qtd.</th></tr></thead><tbody>${itemsRows}</tbody></table></div>
    <div class="total-bar"><small>Valor total da proposta</small><strong>${escapeHtml(money(Number(budget.total)))}</strong></div>
    <div class="validity"><strong>Proposta válida até ${displayDay(dueOf(budget))}.</strong> Valores sujeitos a confirmação após visita técnica. Condições de pagamento a combinar.</div>
    <div class="bottom">
      <div class="sig"><div class="sig-line">Assinatura — Escadas Gomes</div></div>
      <div class="foot">Escadas Gomes · Orçamento #${quoteCode(budget.quote_number)}<br/>${escapeHtml(dateStr)}</div>
    </div>
  </div>
  <script>window.onload=function(){setTimeout(function(){window.print();},400);}</script>
  </body></html>`);
  printWindow.document.close();
}

type KitItem = { material_id: string; quantity: number };
type Kit = {
  id: string;
  name: string;
  description: string;
  stair_type_id: string | null;
  stair_size_id: string | null;
  items: KitItem[];
};
type KitStore = {
  groups: Kit[];
  issue: string;
  save: (group: Kit) => Promise<void>;
  remove: (group: Kit) => Promise<boolean>;
};
function useKits(demo: boolean, owner?: string): KitStore {
  const [groups, setGroups] = usePreviewState<Kit[]>('Kits', []);
  const [issue, setIssue] = useState('');
  useEffect(() => {
    if (demo) return;
    setGroups([]);
    if (!owner) return;
    let active = true;
    void supabase
      .from(development ? 'kit_list' : 'material_groups')
      .select<string, Kit>(
        development
          ? '*'
          : 'id,name,description,stair_type_id,stair_size_id,items:material_group_items(material_id,quantity)',
      )
      .order('name')
      .then(({ data, error }) => {
        if (!active) return;
        setIssue(
          error
            ? 'Não foi possível carregar os grupos. Verifique a conexão e a migração do banco.'
            : '',
        );
        if (data) setGroups(data as Kit[]);
      });
    return () => {
      active = false;
    };
  }, [owner, demo, setGroups]);
  async function save(group: Kit) {
    const next = { ...group, name: group.name.trim() };
    if (
      !next.name ||
      groups.some(
        (g) =>
          g.id !== group.id && g.name.toLowerCase() === next.name.toLowerCase(),
      )
    )
      throw new Error('Escolha um nome único para o grupo.');
    if (!demo) {
      const { data, error } = await supabase.rpc('save_material_group', {
        payload: { ...next, id: next.id || null },
      });
      if (error || !data)
        throw new Error(
          'Não foi possível salvar. Confira o nome e os materiais.',
        );
      next.id = data;
    } else if (!next.id) next.id = uid();
    setGroups((old) =>
      [...old.filter((g) => g.id !== next.id), next].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
  }
  async function remove(group: Kit) {
    if (
      !window.confirm(
        'Excluir o grupo “' +
          group.name +
          '”? Os orçamentos salvos serão mantidos.',
      )
    )
      return false;
    if (!demo) {
      const { error } = await supabase
        .from('material_groups')
        .delete()
        .eq('id', group.id)
        .select('id')
        .single();
      if (error) throw new Error('Não foi possível excluir o grupo.');
    }
    setGroups((old) => old.filter((g) => g.id !== group.id));
    return true;
  }
  return { groups, issue, save, remove };
}

const materialNames = new Intl.Collator('pt-BR', {
  numeric: true,
  sensitivity: 'base',
});

function KitContents({
  items,
  materials,
}: {
  items: Kit['items'];
  materials: CatalogItem[];
}) {
  const [order, setOrder] = useState(0);
  const Icon = [ArrowUpDown, ArrowDownAZ, ArrowDownZA][order];
  const action = [
    'Ordenar materiais de A a Z',
    'Ordenar materiais de Z a A',
    'Restaurar ordem original',
  ][order];
  const rows = items.map((item) => ({
    ...item,
    material: materials.find((m) => m.id === item.material_id),
  }));
  if (order) {
    rows.sort(
      (a, b) =>
        (order === 1 ? 1 : -1) *
        materialNames.compare(a.material?.name ?? '', b.material?.name ?? ''),
    );
  }
  return (
    <details>
      <summary>
        {items.length} {items.length === 1 ? 'material' : 'materiais'}
        {items.length > 1 && (
          <button
            type="button"
            className="kit-sort"
            title={action}
            aria-label={action}
            onClick={(event) => {
              event.preventDefault();
              setOrder((order + 1) % 3);
            }}
          >
            <Icon size={17} aria-hidden="true" />
          </button>
        )}
      </summary>
      {rows.map(({ material_id, material, quantity }) => (
        <p key={material_id}>
          {material?.name} · {quantity.toLocaleString('pt-BR')} {material?.unit}
        </p>
      ))}
    </details>
  );
}

function KitManager({
  kits,
  materials,
  stairTypes,
  sizes,
  children,
}: {
  kits: KitStore;
  materials: CatalogItem[];
  stairTypes: CatalogItem[];
  sizes: CatalogItem[];
  children: React.ReactNode;
}) {
  const [query, search] = useState('');
  const { inactive, notify } = useRegistry();
  const clone = (g: Kit) => ({
    ...g,
    id: '',
    name: copyName(g.name),
    items: g.items.map((i) => ({ ...i })),
  });
  const [show, setShow] = useState(false);
  const [draft, edit] = useState<Kit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  async function run(task: () => Promise<void | boolean>, repeat = false) {
    setBusy(true);
    report('');
    try {
      if ((await task()) === false) return;
      notify(draft ? 'Grupo salvo com sucesso.' : 'Grupo excluído.');
      edit(repeat && draft ? clone(draft) : null);
    } catch (e) {
      report(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setBusy(false);
    }
  }
  const next = materials.find(
    (m) =>
      !inactive.includes(m.id) &&
      !draft?.items.some((i) => i.material_id === m.id),
  );
  return (
    <>
      <div className="kit-tabs">
        {['Materiais individuais', 'Grupos de materiais'].map((title, i) => (
          <button
            key={title}
            aria-pressed={show === !!i}
            onClick={() => setShow(!!i)}
          >
            {title}
          </button>
        ))}
      </div>
      {!show ? (
        children
      ) : (
        <section className="kits">
          <div className="kit-row">
            <div>
              <h3>Grupos de materiais</h3>
              <p>
                Monte uma lista padrão e ajuste as quantidades em cada
                orçamento.
              </p>
            </div>
            <button
              className="primary-button"
              disabled={!materials.length || !!kits.issue || busy}
              onClick={() => {
                report('');
                edit({
                  id: '',
                  name: '',
                  description: '',
                  stair_type_id: null,
                  stair_size_id: null,
                  items: [],
                });
              }}
            >
              <Plus size={16} /> Novo grupo
            </button>
          </div>
          {kits.issue ||
            (!materials.length
              ? 'Cadastre materiais individuais para começar.'
              : !kits.groups.length && 'Nenhum grupo cadastrado.')}
          {!draft && error && <p role="alert">{error}</p>}
          <Lookup
            label="Pesquisar grupos e materiais"
            value={query}
            set={search}
          />
          {kits.groups
            .filter((g) =>
              matches(
                query,
                g.name,
                g.description,
                ...g.items.map(
                  (i) => materials.find((m) => m.id === i.material_id)?.name,
                ),
              ),
            )
            .map((g) => (
              <article key={g.id}>
                <div className="kit-row">
                  <div>
                    <strong>{g.name}</strong>
                    <p>
                      {[
                        stairTypes.find((t) => t.id === g.stair_type_id)?.name,
                        sizes.find((t) => t.id === g.stair_size_id)?.label,
                        g.description,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <ActionsBar
                    id={g.id}
                    name={g.name}
                    details={{
                      Descrição: g.description,
                      Tipo: stairTypes.find((t) => t.id === g.stair_type_id)
                        ?.name,
                      Tamanho: sizes.find((t) => t.id === g.stair_size_id)
                        ?.label,
                      Materiais: g.items.map((i) => (
                        <p key={i.material_id}>
                          {materials.find((m) => m.id === i.material_id)?.name}{' '}
                          × {i.quantity}
                        </p>
                      )),
                    }}
                    edit={() => {
                      report('');
                      edit(g);
                    }}
                    copy={() => {
                      report('');
                      edit(clone(g));
                    }}
                    remove={() => void run(() => kits.remove(g))}
                  />
                </div>
                <KitContents items={g.items} materials={materials} />
              </article>
            ))}
        </section>
      )}
      {draft && (
        <ModalShell
          title={draft.id ? 'Editar grupo' : 'Novo grupo'}
          subtitle="O tipo e o tamanho são opcionais e servem para sugerir o grupo no orçamento."
          onClose={() => {
            if (!busy) edit(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && draft.items.length)
                void run(() => kits.save(draft), again(e));
            }}
          >
            <div className="form-grid">
              <label className="wide">
                Nome do grupo
                <input
                  required
                  value={draft.name}
                  placeholder="Viga central – 3 metros"
                  onChange={(e) => edit({ ...draft, name: e.target.value })}
                />
              </label>
              <label className="wide">
                Descrição
                <input
                  value={draft.description}
                  onChange={(e) =>
                    edit({ ...draft, description: e.target.value })
                  }
                />
              </label>
              <label>
                Tipo de escada
                <select
                  value={draft.stair_type_id || ''}
                  onChange={(e) =>
                    edit({ ...draft, stair_type_id: e.target.value || null })
                  }
                >
                  <option value="">Qualquer tipo</option>
                  {stairTypes
                    .filter(
                      (x) =>
                        !inactive.includes(x.id) ||
                        x.id === draft.stair_type_id,
                    )
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Tamanho
                <select
                  value={draft.stair_size_id || ''}
                  onChange={(e) =>
                    edit({ ...draft, stair_size_id: e.target.value || null })
                  }
                >
                  <option value="">Qualquer medida</option>
                  {sizes
                    .filter(
                      (x) =>
                        !inactive.includes(x.id) ||
                        x.id === draft.stair_size_id,
                    )
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <div className="lines-heading">
              <h3>Composição</h3>
              <button
                type="button"
                className="outline-button small"
                disabled={!next}
                onClick={() =>
                  next &&
                  edit({
                    ...draft,
                    items: [
                      ...draft.items,
                      { material_id: next.id, quantity: 1 },
                    ],
                  })
                }
              >
                + Adicionar material
              </button>
            </div>
            {draft.items.map((item, i) => {
              const patch = (value: Partial<KitItem>) =>
                edit({
                  ...draft,
                  items: draft.items.map((it, j) =>
                    i === j ? { ...it, ...value } : it,
                  ),
                });
              return (
                <div className="kit-line" key={item.material_id}>
                  <label>
                    Material
                    <select
                      value={item.material_id}
                      onChange={(e) => patch({ material_id: e.target.value })}
                    >
                      {materials
                        .filter(
                          (x) =>
                            !inactive.includes(x.id) ||
                            x.id === item.material_id,
                        )
                        .map((m) => (
                          <option
                            key={m.id}
                            value={m.id}
                            disabled={draft.items.some(
                              (it, j) => j !== i && it.material_id === m.id,
                            )}
                          >
                            {m.name} · {m.unit}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Qtd. padrão
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={item.quantity || ''}
                      onChange={(e) =>
                        patch({ quantity: Number(e.target.value) })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    aria-label="Remover material"
                    className="icon-button danger"
                    onClick={() =>
                      edit({
                        ...draft,
                        items: draft.items.filter((_, j) => i !== j),
                      })
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              );
            })}
            {error && <p role="alert">{error}</p>}
            <div className="modal-actions">
              <button
                disabled={busy}
                type="button"
                className="outline-button"
                onClick={() => edit(null)}
              >
                Cancelar
              </button>
              <button
                className="primary-button"
                disabled={busy || !draft.items.length}
              >
                Salvar grupo
              </button>
              {!draft.id && <Repeat disabled={busy || !draft.items.length} />}
            </div>
          </form>
        </ModalShell>
      )}
    </>
  );
}

function SettingsPage({
  email,
  userId,
  days,
  saveDays,
  kits,
  onOpenCatalog,
  onEditCatalogItem,
  onDeleteCatalogItem,
  showNotice,
  demoMode,
  stairTypes,
  sizes,
  materials,
  ledger,
}: {
  email: string;
  userId?: string;
  days: number;
  saveDays: (value: number) => Promise<boolean>;
  kits: KitStore;
  onOpenCatalog: (kind: CatalogKind) => void;
  onEditCatalogItem: (kind: CatalogKind, item: CatalogItem) => void;
  onDeleteCatalogItem: (kind: CatalogKind, id: string) => void;
  showNotice: (text: string) => void;
  demoMode: boolean;
  stairTypes: CatalogItem[];
  sizes: CatalogItem[];
  materials: CatalogItem[];
  ledger: ReturnType<typeof useLedger>;
}) {
  const [tab, setTab] = useState('perfil');

  return (
    <>
      <PageIntro
        eyebrow="Preferências"
        title="Configurações"
        description="Personalize seus cadastros e deixe o sistema com a sua cara."
      />
      <div className="settings-layout">
        <aside className="settings-nav">
          {[
            ['perfil', <UserRound size={17} />, 'Meu perfil'],
            ['prazos', <FileText size={17} />, 'Orçamentos'],
            ['indicadores', <Users size={17} />, 'Indicadores e parceiros'],
            ['categorias', <BarChart3 size={17} />, 'Categorias'],
            ['escadas', <Hammer size={17} />, 'Tipos de escada'],
            ['materiais', <Building2 size={17} />, 'Materiais'],
            ['medidas', <SlidersHorizontal size={17} />, 'Tamanhos'],
            ['senha', <ShieldCheck size={17} />, 'Segurança'],
          ].map(([key, icon, label]) => (
            <button
              key={String(key)}
              className={tab === key ? 'active' : ''}
              onClick={() => setTab(String(key))}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </aside>
        <section className="surface-panel settings-content">
          {tab === 'indicadores' && <Partners />}
          {tab === 'prazos' && <Preferences days={days} save={saveDays} />}
          {tab === 'perfil' && (
            <Profile email={email} userId={userId} mask={maskPhone} />
          )}

          {tab === 'categorias' && <Groups f={ledger} />}
          {tab === 'escadas' && (
            <CatalogManager
              kind="stair_types"
              onOpen={onOpenCatalog}
              onEdit={onEditCatalogItem}
              onDelete={onDeleteCatalogItem}
              items={stairTypes}
            />
          )}
          {tab === 'materiais' && (
            <KitManager
              kits={kits}
              materials={materials}
              stairTypes={stairTypes}
              sizes={sizes}
            >
              <CatalogManager
                kind="materials"
                onOpen={onOpenCatalog}
                onEdit={onEditCatalogItem}
                onDelete={onDeleteCatalogItem}
                items={materials}
              />
            </KitManager>
          )}
          {tab === 'medidas' && (
            <CatalogManager
              kind="stair_sizes"
              onOpen={onOpenCatalog}
              onEdit={onEditCatalogItem}
              onDelete={onDeleteCatalogItem}
              items={sizes}
            />
          )}
          {tab === 'senha' && (
            <PasswordForm showNotice={showNotice} demoMode={demoMode} />
          )}
        </section>
      </div>
    </>
  );
}
function CatalogManager({
  kind,
  onOpen,
  onEdit,
  onDelete,
  items,
}: {
  kind: CatalogKind;
  onOpen: (kind: CatalogKind) => void;
  onEdit: (kind: CatalogKind, item: CatalogItem) => void;
  onDelete: (kind: CatalogKind, id: string) => void;
  items: CatalogItem[];
}) {
  const [query, search] = useState('');
  const titles: Record<CatalogKind, [string, string]> = {
    stair_types: [
      'Tipos de escada',
      'Cadastre os modelos que sua empresa fabrica',
    ],
    materials: ['Materiais', 'Itens que podem compor um orçamento'],
    stair_sizes: [
      'Tamanhos de escada',
      'Medidas prontas para agilizar sua proposta',
    ],
  };
  return (
    <>
      <div className="panel-heading">
        <SectionHeading title={titles[kind][0]} text={titles[kind][1]} />
        <button className="primary-button small" onClick={() => onOpen(kind)}>
          <Plus size={16} /> Adicionar
        </button>
      </div>
      <Lookup label="Pesquisar cadastros" value={query} set={search} />
      {items.length === 0 ? (
        <div className="settings-empty">
          <Hammer size={24} />
          <p>Cadastros personalizados</p>
          <small>Use o botão acima para adicionar novos itens.</small>
        </div>
      ) : (
        <div className="catalog-list">
          {items
            .filter((i) =>
              matches(query, i.name, i.label, i.unit, i.description),
            )
            .map((item) => (
              <div className="catalog-list-item" key={item.id}>
                <span className="catalog-item-name">
                  {item.name ?? item.label}
                </span>
                {item.meters != null && (
                  <span className="catalog-item-meta">{item.meters} m</span>
                )}
                {item.unit && (
                  <span className="catalog-item-meta">{item.unit}</span>
                )}
                {item.kind && (
                  <span className="catalog-item-meta">
                    {item.kind === 'receita' ? 'Receita' : 'Despesa'}
                  </span>
                )}
                <ActionsBar
                  id={item.id}
                  name={item.name || item.label || ''}
                  details={
                    kind === 'materials'
                      ? { Unidade: item.unit, Descrição: item.description }
                      : kind === 'stair_sizes'
                        ? { Metros: item.meters }
                        : { Tipo: item.name }
                  }
                  edit={() => onEdit(kind, item)}
                  copy={() =>
                    onEdit(kind, {
                      ...item,
                      id: '',
                      ...(kind === 'stair_sizes'
                        ? { label: copyName(item.label || '') }
                        : { name: copyName(item.name || '') }),
                    })
                  }
                  remove={() => onDelete(kind, item.id)}
                />
              </div>
            ))}
        </div>
      )}
    </>
  );
}
function PasswordForm({
  showNotice,
  demoMode,
}: {
  showNotice: (text: string) => void;
  demoMode: boolean;
}) {
  const [password, setPassword] = useState('');
  if (development)
    return (
      <p>
        A autenticação é compartilhada com a produção. A alteração de senha está
        desativada em DEV.
      </p>
    );
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (demoMode) {
      setPassword('');
      showNotice('Senha alterada (demonstração).');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (!error) {
      setPassword('');
      showNotice('Senha alterada com sucesso.');
    }
  }
  return (
    <form onSubmit={submit}>
      <SectionHeading title="Segurança" text="Atualize sua senha de acesso." />
      <label>
        Nova senha
        <input
          type="password"
          minLength={6}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Digite uma nova senha"
          required
        />
      </label>
      <button className="primary-button">Alterar senha</button>
    </form>
  );
}
function SectionHeading({ title, text }: { title: string; text: string }) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}

type Site = {
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  postal_code: string;
};
type Terms = {
  validity_days: number;
  job_address: Site;
  same_address: boolean;
};
function siteOf(c?: Partial<Site>): Site {
  return {
    street: c?.street || '',
    number: c?.number || '',
    neighborhood: c?.neighborhood || '',
    city: c?.city || '',
    state: c?.state || '',
    postal_code: c?.postal_code || '',
  };
}
function dayBR(timestamp?: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
  }).format(timestamp ? new Date(timestamp) : new Date());
}
function dueDay(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
const displayDay = (day: string) => day.split('-').reverse().join('/');
const dueOf = (budget: Budget) =>
  dueDay(dayBR(budget.created_at), budget.validity_days ?? 15);
function Deadline({ budget, today }: { budget: Budget; today: string }) {
  if (budget.status !== 'pendente') return null;
  const end = dueOf(budget);
  const [kind, label] =
    end < today
      ? ['late', 'Vencido']
      : end <= dueDay(today, 3)
        ? ['soon', 'Vence em breve']
        : ['ok', 'Vigente'];
  return (
    <small className={'deadline ' + kind}>
      {label} · {displayDay(end)}
    </small>
  );
}
function Preferences({
  days,
  save,
}: {
  days: number;
  save: (value: number) => Promise<boolean>;
}) {
  const [value, set] = useState(String(days));
  const [note, notify] = useState('');
  const [busy, wait] = useState(false);
  useEffect(() => set(String(days)), [days]);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        wait(true);
        try {
          notify(
            (await save(Number(value)))
              ? 'Validade padrão salva.'
              : 'Não foi possível salvar a validade.',
          );
        } finally {
          wait(false);
        }
      }}
    >
      <SectionHeading
        title="Orçamentos"
        text="O prazo conta a partir da emissão, em dias corridos. Propostas já salvas mantêm a validade original."
      />
      <label>
        Validade padrão (dias)
        <input
          type="number"
          min="1"
          max="3650"
          required
          value={value}
          onChange={(e) => {
            set(e.target.value);
            notify('');
          }}
        />
      </label>
      <div>
        <button className="primary-button" disabled={busy}>
          Salvar validade
        </button>
      </div>
      <p role="status">{note}</p>
    </form>
  );
}
function PersonTags({
  client,
  budgets,
}: {
  client: Client;
  budgets: Budget[];
}) {
  const rows = budgets.filter((b) => b.client_id === client.id);
  const approvals = rows.filter((b) => b.status === 'aprovado').length;
  const key =
    approvals > 1
      ? 'repeat'
      : approvals
        ? 'won'
        : rows.some((b) => b.status === 'pendente')
          ? 'pending'
          : rows.length
            ? 'lost'
            : 'new';
  return (
    <div className="person-tags">
      <span className="soft-badge">
        {client.person_type === 'juridica'
          ? 'Pessoa jurídica'
          : 'Pessoa física'}
      </span>
      <span className={'rel-pill rel-' + key}>
        {relationshipLabels[key]}
        {approvals > 1 ? ' · ' + approvals + ' aprovações' : ''}
      </span>
    </div>
  );
}
function usePostal<T extends Site>(
  form: T,
  setForm: React.Dispatch<React.SetStateAction<T>>,
) {
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  const autoAddress = useRef(false);
  const cepInput = useRef<HTMLInputElement>(null);
  const numberInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => request.current?.abort(), []);

  function change(key: string, value: string) {
    if (loading && ['street', 'neighborhood', 'city', 'state'].includes(key)) {
      request.current?.abort();
      setLoading(false);
      setNotice('Continue preenchendo o endereço manualmente.');
    }
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function lookup(input: HTMLInputElement) {
    request.current?.abort();
    const digits = input.value.replace(/\D/g, '').slice(0, 8);
    if (autoAddress.current && digits !== form.postal_code.replace(/\D/g, '')) {
      autoAddress.current = false;
      setForm((current) => ({
        ...current,
        street: '',
        neighborhood: '',
        city: '',
        state: '',
      }));
    }
    change('postal_code', digits.replace(/^(\d{5})(\d+)/, '$1-$2'));
    setNotice('');
    setLoading(digits.length === 8);
    if (digits.length !== 8) return;

    const controller = new AbortController();
    request.current = controller;
    setNotice('Buscando endereço…');
    let missing = 0;
    let partial:
      | { street: string; neighborhood: string; city: string; state: string }
      | undefined;
    const local = (
      window as Window & { demoPostalCodes?: Record<string, string[]> }
    ).demoPostalCodes?.[digits];
    const sources = [
      `https://viacep.com.br/ws/${digits}/json/`,
      `https://brasilapi.com.br/api/cep/v1/${digits}`,
      `https://cep.awesomeapi.com.br/json/${digits}`,
    ];
    for (const url of sources) {
      const attempt = new AbortController();
      const stop = () => attempt.abort();
      controller.signal.addEventListener('abort', stop);
      const timer = window.setTimeout(stop, local ? 1600 : 3500);
      try {
        const response = await fetch(url, {
          signal: attempt.signal,
          referrerPolicy: 'no-referrer',
        });
        if (response.status === 404) {
          missing++;
          continue;
        }
        if (!response.ok) continue;
        const data = await response.json();
        if (data.erro) {
          missing++;
          continue;
        }
        if (data.cep?.replace(/\D/g, '') !== digits) continue;
        const address = {
          street: data.logradouro || data.street || data.address || '',
          neighborhood: data.bairro || data.neighborhood || data.district || '',
          city: data.localidade || data.city,
          state: data.uf || data.state,
        };
        if (!address.city || !address.state) continue;
        if (!partial || (address.street && !partial.street)) partial = address;
        if (address.street && address.neighborhood) {
          partial = address;
          break;
        }
      } catch {
        if (controller.signal.aborted) return;
      } finally {
        window.clearTimeout(timer);
        controller.signal.removeEventListener('abort', stop);
      }
      if (controller.signal.aborted) return;
    }
    if (controller.signal.aborted) return;
    setLoading(false);
    const offline = !partial && missing < 2 && local;
    const result =
      partial ||
      (offline
        ? {
            street: offline[0],
            neighborhood: offline[1],
            city: offline[2],
            state: 'MG',
          }
        : undefined);
    if (!result) {
      setNotice(
        missing >= 2
          ? 'CEP não encontrado. Confira os números ou preencha manualmente.'
          : 'Falha na consulta. Tente novamente ou preencha o endereço manualmente.',
      );
      return;
    }
    autoAddress.current = true;
    setForm((current) => ({ ...current, ...result }));
    setNotice(
      offline
        ? 'Base local de 2012. Confirme o endereço antes de salvar.'
        : result.street && result.neighborhood
          ? 'Confira o endereço encontrado.'
          : 'Endereço parcial. Complete os campos em branco.',
    );
    if (result.street && document.activeElement === input)
      numberInput.current?.focus();
  }

  return { change, lookup, notice, loading, cepInput, numberInput };
}
function ClientModal({
  existing,
  refresh,
  editing,
  onClose,
  onSaved,
  demoMode,
  demoSave,
  demoUpdate,
}: {
  existing: Client[];
  refresh: () => void;
  editing: Client | null;
  onClose: () => void;
  onSaved: () => void;
  demoMode: boolean;
  demoSave: (data: Record<string, string>) => Promise<void>;
  demoUpdate: (id: string, data: Record<string, string>) => Promise<void>;
}) {
  const [error, report] = useState('');
  const { notify } = useRegistry();
  const [round, next] = useState(0);
  const [form, setForm] = useState({
    person_type: editing?.person_type ?? 'fisica',
    name: editing?.name ?? '',
    rg: editing?.rg ?? '',
    cpf_cnpj: editing?.cpf_cnpj ?? '',
    sex: (editing?.sex ?? '') as Sex,
    phone: maskPhone(editing?.phone ?? ''),
    birth_date: editing?.birth_date ?? '',
    street: editing?.street ?? '',
    number: editing?.number ?? '',
    neighborhood: editing?.neighborhood ?? '',
    city: editing?.city ?? '',
    state: editing?.state ?? '',
    postal_code: editing?.postal_code ?? '',
  });
  const [saving, setSaving] = useState(false);
  const { change, lookup, notice, loading, cepInput, numberInput } = usePostal(
    form,
    setForm,
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    const doc = form.cpf_cnpj.replace(/\D/g, '');
    if (!form.name.trim()) return report('Informe o nome.');
    if (
      doc &&
      existing.some(
        (c) => c.id !== editing?.id && c.cpf_cnpj.replace(/\D/g, '') === doc,
      )
    )
      return report('CPF ou CNPJ já cadastrado.');
    const repeat = again(event);
    setSaving(true);
    report('');
    try {
      if (demoMode) {
        if (editing?.id) await demoUpdate(editing.id, form);
        else await demoSave(form);
      } else {
        const payload = { ...form, birth_date: form.birth_date || null };
        const table = supabase.from('clients');
        const result = await (
          editing?.id
            ? table.update(payload).eq('id', editing.id)
            : table.insert(payload)
        )
          .select('id')
          .single();
        if (result.error)
          return report(
            result.error.code === '23505'
              ? 'CPF ou CNPJ já cadastrado.'
              : 'Falha ao salvar o cliente.',
          );
      }
      if (!repeat) return onSaved();
      refresh();
      notify('Cliente salvo. Nova cópia pronta.');
      next(round + 1);
      setForm({ ...form, name: copyName(form.name), rg: '', cpf_cnpj: '' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      key={round}
      title={
        editing?.id
          ? 'Editar cliente'
          : editing || round
            ? 'Duplicar cliente'
            : 'Cadastrar novo cliente'
      }
      subtitle="Preencha os dados que você tiver. Os demais podem ficar para depois."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="person-toggle">
          <button
            type="button"
            className={form.person_type === 'fisica' ? 'active' : ''}
            onClick={() => change('person_type', 'fisica')}
          >
            Pessoa física
          </button>
          <button
            type="button"
            className={form.person_type === 'juridica' ? 'active' : ''}
            onClick={() => change('person_type', 'juridica')}
          >
            Pessoa jurídica
          </button>
        </div>{' '}
        <div className="form-grid client-fields">
          <label className="wide">
            {form.person_type === 'fisica' ? 'Nome completo' : 'Razão social'}
            <input
              value={form.name}
              onChange={(event) => change('name', event.target.value)}
              placeholder="Digite o nome do cliente"
              required
            />
          </label>
          {form.person_type === 'fisica' ? (
            <>
              <label>
                CPF
                <input
                  value={form.cpf_cnpj}
                  onChange={(event) =>
                    change('cpf_cnpj', maskCPF(event.target.value))
                  }
                  placeholder="000.000.000-00"
                  inputMode="numeric"
                />
              </label>
              <label>
                RG
                <input
                  value={form.rg}
                  onChange={(event) => change('rg', event.target.value)}
                  placeholder="RG do cliente"
                />
              </label>
              <label>
                Sexo
                <select
                  value={form.sex}
                  onChange={(event) => change('sex', event.target.value)}
                >
                  <option value="">Não informar</option>
                  <option value="masculino">Masculino</option>
                  <option value="feminino">Feminino</option>
                  <option value="outro">Outro</option>
                </select>
              </label>
              <label>
                Data de nascimento
                <input
                  type="date"
                  value={form.birth_date}
                  onChange={(event) => change('birth_date', event.target.value)}
                />
              </label>
            </>
          ) : (
            <label>
              CNPJ
              <input
                value={form.cpf_cnpj}
                onChange={(event) => change('cpf_cnpj', event.target.value)}
                placeholder="CNPJ da empresa"
              />
            </label>
          )}
          <label className={form.person_type === 'fisica' ? 'wide' : ''}>
            Telefone / WhatsApp
            <input
              value={form.phone}
              onChange={(event) =>
                change('phone', maskPhone(event.target.value))
              }
              placeholder="(00) 00000-0000"
              inputMode="numeric"
            />
          </label>
          <h3 className="wide">Endereço</h3>
          <label>
            CEP
            <input
              inputMode="numeric"
              ref={cepInput}
              autoComplete="postal-code"
              placeholder="00000-000"
              value={form.postal_code}
              onChange={(event) => void lookup(event.currentTarget)}
            />
          </label>
          <label>
            Número
            <input
              ref={numberInput}
              value={form.number}
              onChange={(event) => change('number', event.target.value)}
            />
          </label>
          <small className="wide" role="status">
            {notice}{' '}
            {!loading &&
              (notice.startsWith('Falha') || notice.startsWith('CEP não')) && (
                <button
                  type="button"
                  className="outline-button"
                  onClick={() =>
                    cepInput.current && void lookup(cepInput.current)
                  }
                >
                  Tentar novamente
                </button>
              )}
          </small>
          <label>
            Rua
            <input
              value={form.street}
              onChange={(event) => change('street', event.target.value)}
              placeholder="Rua, avenida ou rodovia"
            />
          </label>
          <label>
            Bairro
            <input
              value={form.neighborhood}
              onChange={(event) => change('neighborhood', event.target.value)}
            />
          </label>
          <label>
            Cidade
            <input
              value={form.city}
              onChange={(event) => change('city', event.target.value)}
            />
          </label>
          <label>
            Estado
            <input
              value={form.state}
              onChange={(event) => change('state', event.target.value)}
              placeholder="UF"
            />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <ModalActions
          onClose={onClose}
          saving={saving}
          disabled={loading}
          editing={!!editing?.id}
          repeat={!editing?.id}
        />
      </form>
    </ModalShell>
  );
}

function BudgetDetailModal({
  budgets,
  budget,
  clients,
  materials,
  onClose,
  onPrint,
}: {
  budgets: Budget[];
  budget: Budget;
  clients: Client[];
  materials: CatalogItem[];
  onClose: () => void;
  onPrint: (b: Budget) => void;
}) {
  const client = clients.find((c) => c.id === budget.client_id);
  const items = budget.budget_items ?? [];
  const statusLabel =
    budget.status === 'aprovado'
      ? 'Aprovado'
      : budget.status === 'recusado'
        ? 'Recusado'
        : 'Pendente';
  return (
    <ModalShell
      title={`Orçamento #${quoteCode(budget.quote_number)}`}
      subtitle={clientName(budget)}
      onClose={onClose}
    >
      <div className="detail-view">
        <div className="detail-status-row">
          <span className={`status ${budget.status}`}>
            <span />
            {statusLabel}
          </span>
          <strong className="detail-total">
            {money(Number(budget.total))}
          </strong>
        </div>
        <div className="detail-info-grid">
          <div className="detail-info-item">
            <small>Cliente</small>
            <strong>{clientName(budget)}</strong>
            <span>{client?.phone}</span>
            {client && <PersonTags client={client} budgets={budgets} />}
          </div>
          <div className="detail-info-item">
            <small>Tipo de escada</small>
            <strong>{stairName(budget)}</strong>
          </div>
          <div className="detail-info-item">
            <small>Tamanho</small>
            <strong>{sizeLabel(budget)}</strong>
          </div>
          <div className="detail-info-item">
            <small>Emissão</small>
            <strong>{displayDay(dayBR(budget.created_at))}</strong>
            <small>Válido até {displayDay(dueOf(budget))}</small>
          </div>
        </div>
        <div className="quote-address">
          <b>Endereço da obra</b>
          {addressOf(budget.job_address ?? client) || 'Não informado'}
        </div>
        <div className="detail-section">
          <h3>Materiais</h3>
          {items.length === 0 ? (
            <p className="detail-empty">
              Nenhum material vinculado a este orçamento.
            </p>
          ) : (
            <div className="detail-materials">
              {items.map((item, index) => {
                const mat = materials.find((m) => m.id === item.material_id);
                return (
                  <div
                    className="detail-material-item"
                    key={`${index}-${item.material_id}`}
                  >
                    <div>
                      <strong>{item.material_name || mat?.name || '—'}</strong>
                      {(item.material_description ?? mat?.description) && (
                        <small>
                          {item.material_description ?? mat?.description}
                        </small>
                      )}
                    </div>
                    <span className="detail-qty">
                      {item.quantity} {item.material_unit ?? mat?.unit ?? 'un'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="detail-actions">
          <button className="outline-button" onClick={onClose}>
            Fechar
          </button>
          <button className="primary-button" onClick={() => onPrint(budget)}>
            <Download size={16} /> Gerar PDF
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
function addressOf(c?: Partial<Site>) {
  const cep = c?.postal_code
    ?.replace(/\D/g, '')
    .replace(/^(\d{5})(\d{3})$/, '$1-$2');
  return [
    [c?.street?.trim(), c?.number?.trim()].filter(Boolean).join(', '),
    c?.neighborhood,
    [c?.city, c?.state].filter(Boolean).join(' / '),
    cep && 'CEP ' + cep,
  ]
    .filter(Boolean)
    .join(' · ');
}
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
function BudgetCustomer({
  budgets,
  clients,
  value,
  choose,
}: {
  budgets: Budget[];
  clients: Client[];
  value: string;
  choose: (id: string) => void;
}) {
  const { inactive } = useRegistry();
  const current = clients.find((c) => c.id === value);
  const [query, search] = useState('');
  const [open, toggle] = useState(false);
  const [active, highlight] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const options = useMemo(() => {
    const terms = fold(query).split(/\s+/);
    const digits = query.replace(/\D/g, '');
    return clients.filter((c) => {
      if (inactive.includes(c.id)) return false;
      const text = fold(
        [c.name, c.city, c.neighborhood, c.street, c.phone, c.cpf_cnpj].join(
          ' ',
        ),
      );
      return (
        terms.every((t) => text.includes(t)) ||
        (digits &&
          !/[a-z]/i.test(fold(query)) &&
          [c.cpf_cnpj, c.phone, c.postal_code].some((v) =>
            v?.replace(/\D/g, '').includes(digits),
          ))
      );
    });
  }, [query, clients, inactive]);
  const [limit, expand] = useState(20);
  const visible = options.slice(0, Math.max(limit, active + 1));
  useEffect(() => {
    if (open)
      document
        .getElementById('person-option-' + active)
        ?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);
  function select(id: string) {
    choose(id);
    toggle(false);
    search('');
    highlight(0);
  }
  return (
    <section
      className="quote-customer"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
    >
      <div className="quote-title">
        <span>01</span> Cliente
      </div>
      {current && !open ? (
        <div className="quote-person">
          <div>
            <strong>{current.name}</strong>
            <PersonTags client={current} budgets={budgets} />
            <small>
              {[current.cpf_cnpj, current.phone].filter(Boolean).join(' · ')}
            </small>
          </div>
          <button
            type="button"
            className="outline-button small"
            onClick={() => {
              toggle(true);
              requestAnimationFrame(() => field.current?.focus());
            }}
          >
            Trocar
          </button>
          <div className="quote-address">
            <b>Endereço do cliente</b>
            {addressOf(current) || 'Não informado'}
            {!current.street && (
              <small>
                Complete a rua no cadastro do cliente antes de emitir o PDF.
              </small>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="quote-search">
            <Search size={18} />
            <input
              ref={field}
              role="combobox"
              aria-label="Pesquisar cliente"
              aria-expanded={open}
              aria-autocomplete="list"
              aria-controls="person-options"
              aria-activedescendant={
                open && visible[active] ? 'person-option-' + active : undefined
              }
              autoComplete="off"
              placeholder="Nome, CPF/CNPJ, telefone ou cidade"
              value={query}
              onFocus={() => toggle(true)}
              onClick={() => toggle(true)}
              onChange={(e) => {
                search(e.target.value);
                expand(20);
                highlight(0);
                toggle(true);
                e.currentTarget.parentElement?.nextElementSibling?.scrollTo(
                  0,
                  0,
                );
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  toggle(false);
                }
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  toggle(true);
                  highlight(
                    Math.max(
                      0,
                      Math.min(
                        options.length - 1,
                        active + (e.key === 'ArrowDown' ? 1 : -1),
                      ),
                    ),
                  );
                }
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (open && visible[active]) select(visible[active].id);
                  else toggle(true);
                }
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Limpar busca"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  search('');
                  highlight(0);
                  field.current?.focus();
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>
          {open && (
            <div
              id="person-options"
              role="listbox"
              aria-label="Clientes encontrados"
              className="quote-results"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (
                  visible.length < options.length &&
                  el.scrollTop + el.clientHeight >= el.scrollHeight - 75
                )
                  expand(visible.length + 20);
              }}
            >
              {visible.map((c, i) => (
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={active === i}
                  id={'person-option-' + i}
                  key={c.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(c.id)}
                >
                  <span className="person-avatar">{c.name[0]}</span>
                  <span>
                    <strong>{c.name}</strong>
                    <small>
                      {[c.cpf_cnpj, c.phone, c.neighborhood, c.city]
                        .filter(Boolean)
                        .join(' · ') || 'Sem dados de contato'}
                    </small>
                  </span>
                </button>
              ))}
              {!visible.length && (
                <p role="status">
                  Nenhum cliente encontrado. Confira o nome ou tente o telefone.
                </p>
              )}
              {options.length > visible.length && (
                <p>
                  Exibindo {visible.length} de {options.length}. Role para ver
                  mais.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function BudgetModal({
  origin,
  days,
  budgets,
  kits,
  editing,
  clients,
  stairTypes,
  sizes,
  materials,
  onClose,
  onSaved,
  demoMode,
  demoSave,
  demoUpdate,
}: {
  origin: Visit | null;
  days: number;
  budgets: Budget[];
  kits: KitStore;
  editing: Budget | null;
  clients: Client[];
  stairTypes: CatalogItem[];
  sizes: CatalogItem[];
  materials: CatalogItem[];
  onClose: () => void;
  onSaved: () => void;
  demoMode: boolean;
  demoSave: (
    data: Terms &
      Referral & {
        client_id: string;
        stair_type_id: string | null;
        stair_size_id: string | null;
        total: number;
        lines: BudgetLine[];
      },
  ) => Promise<void>;
  demoUpdate: (
    id: string,
    data: Terms &
      Referral & {
        client_id: string;
        stair_type_id: string | null;
        stair_size_id: string | null;
        total: number;
        lines: BudgetLine[];
      },
  ) => Promise<void>;
}) {
  const { inactive } = useRegistry();
  const available = kits.groups.filter(
    (g) =>
      !inactive.includes(g.id) &&
      !g.items.some((i) => inactive.includes(i.material_id)),
  );
  const firstMaterial = materials.find((m) => !inactive.includes(m.id));
  const [referral, refer] = useState(initial(editing));
  const paid = usePaid(editing?.id);
  const [clientId, setClientId] = useState(
    editing?.client_id ?? origin?.client_id ?? '',
  );
  const [typeId, setTypeId] = useState(editing?.stair_type_id ?? '');
  const [sizeId, setSizeId] = useState(editing?.stair_size_id ?? '');
  const [total, setTotal] = useState(editing ? String(editing.total) : '');
  const [lines, setLines] = useState<BudgetLine[]>(editing?.budget_items ?? []);
  const [saving, setSaving] = useState(false);
  const addLine = () =>
    setLines([
      ...lines,
      {
        material_id: firstMaterial?.id ?? '',
        material_name: firstMaterial?.name ?? '',
        quantity: 1,
        unit_price: 0,
      },
    ]);
  const updateLine = (index: number, field: keyof BudgetLine, value: string) =>
    setLines(
      lines.map((line, itemIndex) =>
        itemIndex === index
          ? {
              ...line,
              [field]:
                field === 'quantity' || field === 'unit_price'
                  ? Number(value)
                  : value,
              ...(field === 'material_id'
                ? {
                    default_quantity: undefined,
                    material_unit: undefined,
                    material_description: undefined,
                    material_name:
                      materials.find((material) => material.id === value)
                        ?.name ?? '',
                  }
                : {}),
            }
          : line,
      ),
    );
  const [validity, setValidity] = useState(
    String(editing?.validity_days ?? days),
  );
  const issueDay = dayBR(editing?.created_at);
  const valid =
    Number.isInteger(+validity) && +validity > 0 && +validity <= 3650;
  const endDay = valid ? dueDay(issueDay, +validity) : '';
  const [same, setSame] = useState(editing?.same_address ?? !origin);
  const [form, setForm] = useState(
    siteOf(
      editing?.same_address === false ? editing.job_address : origin?.site,
    ),
  );
  const { change, lookup, notice, loading, cepInput, numberInput } = usePostal(
    form,
    setForm,
  );
  const customer = clients.find((c) => c.id === clientId);
  const original =
    editing?.client_id === clientId &&
    editing?.same_address &&
    editing?.job_address;
  const [refresh, setRefresh] = useState(false);
  const site = same
    ? original && !refresh
      ? original
      : siteOf(customer)
    : form;
  const [picker, setPicker] = useState(false);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const signature = (g: Kit) => [typeId, sizeId, g.id].join('/');
  const suggestions = available.filter(
    (g) =>
      (g.stair_type_id || g.stair_size_id) &&
      (!g.stair_type_id || g.stair_type_id === typeId) &&
      (!g.stair_size_id || g.stair_size_id === sizeId) &&
      !ignored.includes(signature(g)),
  );
  function apply(g: Kit) {
    const copy = lines.map((l) => ({ ...l }));
    const repeated = g.items.filter((i) =>
      lines.some((l) => l.material_id === i.material_id),
    );
    const sum =
      !repeated.length ||
      window.confirm(
        'Materiais repetidos: ' +
          repeated
            .map((i) => materials.find((m) => m.id === i.material_id)?.name)
            .join(', ') +
          '. Somar as quantidades? OK para somar. Cancelar para manter as atuais e incluir só os novos itens.',
      );
    let changed = 0;
    for (const item of g.items) {
      const mat = materials.find((m) => m.id === item.material_id);
      if (!mat) {
        setMessage('Material indisponível. Revise o grupo em Configurações.');
        return;
      }
      const old = copy.find((l) => l.material_id === item.material_id);
      if (old) {
        if (!sum) continue;
        old.default_quantity = Number(
          ((old.default_quantity ?? old.quantity) + item.quantity).toFixed(2),
        );
        old.quantity = Number((old.quantity + item.quantity).toFixed(2));
      } else
        copy.push({
          ...item,
          material_name: mat.name || '',
          default_quantity: item.quantity,
          unit_price: 0,
        });
      changed++;
    }
    setLines(copy);
    setPicker(false);
    setIgnored([...ignored, signature(g)]);
    setMessage(
      changed
        ? g.name + ' · Confira as quantidades desta proposta.'
        : 'Quantidades mantidas.',
    );
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!clientId || saving || !valid || (!same && loading)) return;
    setSaving(true);
    setFailure('');
    if (
      referral.partner_id &&
      referral.fixed &&
      referral.rate > Number(total)
    ) {
      setSaving(false);
      setFailure('Comissão superior ao orçamento.');
      return;
    }
    if (
      paid &&
      (Number(total) !== editing?.total || clientId !== editing.client_id)
    ) {
      setSaving(false);
      setFailure('Comissão paga. Cliente e valor estão protegidos.');
      return;
    }
    const data = {
      ...referral,
      validity_days: +validity,
      same_address: same,
      job_address: site,
      client_id: clientId,
      stair_type_id: typeId || null,
      stair_size_id: sizeId || null,
      total: Number(total) || 0,
      lines: lines.map((l) => {
        const mat = materials.find((m) => m.id === l.material_id);
        return {
          ...l,
          material_unit: l.material_unit ?? mat?.unit ?? 'un',
          material_description:
            l.material_description ?? mat?.description ?? '',
        };
      }),
    };
    try {
      if (demoMode) {
        if (editing) await demoUpdate(editing.id, data);
        else await demoSave(data);
      } else {
        const { error } = await supabase.rpc('save_referred_budget', {
          payload: { ...data, id: editing?.id ?? null },
        });
        if (error) throw error;
      }
      onSaved();
    } catch {
      setFailure(
        'Não foi possível salvar o orçamento. Confira os materiais e a conexão.',
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <ModalShell
      title={editing ? 'Editar orçamento' : 'Novo orçamento'}
      subtitle="Monte uma proposta clara e completa para o seu cliente."
      onClose={onClose}
    >
      <form className="quote-form" onSubmit={submit}>
        <BudgetCustomer
          budgets={budgets}
          clients={clients}
          value={clientId}
          choose={setClientId}
        />
        <ReferralFields
          id={editing?.id}
          value={referral}
          set={refer}
          total={Number(total) || 0}
        />
        <div className="quote-title">
          <span>02</span> Endereço da obra
        </div>
        <label className="site-switch">
          <input
            type="checkbox"
            checked={same}
            onChange={(e) => {
              setSame(e.target.checked);
              setRefresh(true);
            }}
          />
          Usar o endereço do cliente
        </label>
        {same ? (
          customer && (
            <div className="quote-address">
              {addressOf(site) || 'Endereço não informado'}
              {original &&
                !refresh &&
                addressOf(site) !== addressOf(customer) && (
                  <button
                    className="outline-button small"
                    type="button"
                    onClick={() => setRefresh(true)}
                  >
                    Atualizar pelo cadastro
                  </button>
                )}
            </div>
          )
        ) : (
          <div className="form-grid site-grid client-fields">
            <label>
              CEP
              <input
                inputMode="numeric"
                ref={cepInput}
                autoComplete="postal-code"
                placeholder="00000-000"
                value={form.postal_code}
                onChange={(event) => void lookup(event.currentTarget)}
              />
            </label>
            <label>
              Número
              <input
                ref={numberInput}
                value={form.number}
                onChange={(event) => change('number', event.target.value)}
              />
            </label>
            <small className="wide" role="status">
              {notice}{' '}
              {!loading &&
                (notice.startsWith('Falha') ||
                  notice.startsWith('CEP não')) && (
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() =>
                      cepInput.current && void lookup(cepInput.current)
                    }
                  >
                    Tentar novamente
                  </button>
                )}
            </small>
            <label>
              Rua
              <input
                required
                value={form.street}
                onChange={(event) => change('street', event.target.value)}
                placeholder="Rua, avenida ou rodovia"
              />
            </label>
            <label>
              Bairro
              <input
                value={form.neighborhood}
                onChange={(event) => change('neighborhood', event.target.value)}
              />
            </label>
            <label>
              Cidade
              <input
                required
                value={form.city}
                onChange={(event) => change('city', event.target.value)}
              />
            </label>
            <label>
              Estado
              <input
                value={form.state}
                onChange={(event) => change('state', event.target.value)}
                placeholder="UF"
              />
            </label>
          </div>
        )}
        <div className="quote-title">
          <span>03</span> Dados da escada
        </div>
        <div className="form-grid">
          <label>
            Tipo de escada
            <select
              value={typeId}
              onChange={(event) => setTypeId(event.target.value)}
            >
              <option value="">Selecione um tipo</option>
              {stairTypes
                .filter((x) => !inactive.includes(x.id) || x.id === typeId)
                .map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Tamanho
            <select
              value={sizeId}
              onChange={(event) => setSizeId(event.target.value)}
            >
              <option value="">Selecione uma medida</option>
              {sizes
                .filter((x) => !inactive.includes(x.id) || x.id === sizeId)
                .map((size) => (
                  <option key={size.id} value={size.id}>
                    {size.label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Valor total (R$)
            <input
              type="number"
              min="0"
              step="0.01"
              value={total}
              onChange={(event) => setTotal(event.target.value)}
              placeholder="0,00"
            />
          </label>
        </div>{' '}
        <div className="kit-row kit-heading">
          <div className="quote-title">
            <span>04</span> Materiais
          </div>
          <div className="kit-actions">
            <button
              type="button"
              className="outline-button small"
              onClick={() => setPicker(!picker)}
            >
              {picker ? 'Fechar grupos' : '+ Adicionar grupo'}
            </button>
            <button
              type="button"
              className="outline-button small"
              disabled={!materials.length}
              onClick={addLine}
            >
              + Adicionar material
            </button>
          </div>
        </div>
        {kits.issue && <p role="alert">{kits.issue}</p>}
        {picker && !available.length && (
          <p>Crie um grupo em Configurações → Materiais.</p>
        )}
        {(picker ? available : suggestions).map((g) => (
          <div className="kit-row kit-suggestion" key={g.id}>
            <div>
              <small>
                {picker ? 'Grupo de materiais' : 'Sugestão para esta escada'}
              </small>
              <br />
              <strong>{g.name}</strong>
              <KitContents items={g.items} materials={materials} />
            </div>
            <div className="kit-actions">
              <button
                type="button"
                className="primary-button small"
                onClick={() => apply(g)}
              >
                Aplicar grupo
              </button>
              {!picker && (
                <button
                  type="button"
                  className="outline-button small"
                  onClick={() => setIgnored([...ignored, signature(g)])}
                >
                  Ignorar
                </button>
              )}
            </div>
          </div>
        ))}
        {message && (
          <p role="status" className="form-hint">
            {message}
          </p>
        )}
        {lines.map((line, index) => (
          <div className="kit-line budget-kit" key={index}>
            <label>
              Material
              <select
                required
                value={line.material_id || ''}
                onChange={(e) =>
                  updateLine(index, 'material_id', e.target.value)
                }
              >
                <option value="">Selecione</option>
                {materials
                  .filter(
                    (x) =>
                      !inactive.includes(x.id) || x.id === line.material_id,
                  )
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.unit}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Padrão
              <output>
                {line.default_quantity?.toLocaleString('pt-BR') ?? '—'}
              </output>
            </label>
            <label>
              Qtd. final
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                value={line.quantity || ''}
                onChange={(e) => updateLine(index, 'quantity', e.target.value)}
              />
            </label>
            <button
              type="button"
              className="icon-button danger"
              aria-label={'Remover ' + line.material_name}
              onClick={() => setLines(lines.filter((_, j) => j !== index))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <div className="quote-title">
          <span>05</span> Validade da proposta
        </div>
        <div className="terms-grid">
          <div>
            Emissão<strong>{displayDay(issueDay)}</strong>
          </div>
          <label>
            Validade (dias)
            <input
              type="number"
              required
              min="1"
              max="3650"
              value={validity}
              onChange={(e) => setValidity(e.target.value)}
            />
          </label>
          <div>
            Válido até<strong>{endDay ? displayDay(endDay) : '—'}</strong>
          </div>
        </div>
        {endDay && endDay < dayBR() && (
          <small role="status">
            Este prazo já terminou. Aumente os dias para prorrogar a proposta.
          </small>
        )}
        {failure && <p role="alert">{failure}</p>}
        {!clientId && (
          <p className="form-hint">
            Selecione um cliente para salvar o orçamento.
          </p>
        )}
        <ModalActions
          disabled={!clientId || (!same && loading) || !valid}
          onClose={onClose}
          saving={saving}
          editing={!!editing}
        />
      </form>
    </ModalShell>
  );
}

function CatalogModal({
  existing,
  refresh,
  kind,
  editing,
  onClose,
  onSaved,
  demoMode,
  demoSave,
  demoUpdate,
}: {
  existing: CatalogItem[];
  refresh: () => void;
  kind: CatalogKind;
  editing: CatalogItem | null;
  onClose: () => void;
  onSaved: () => void;
  demoMode: boolean;
  demoSave: (
    kind: CatalogKind,
    payload: Record<string, unknown>,
  ) => Promise<void>;
  demoUpdate: (
    kind: CatalogKind,
    id: string,
    payload: Record<string, unknown>,
  ) => Promise<void>;
}) {
  const [error, report] = useState('');
  const { notify } = useRegistry();
  const [round, next] = useState(0);
  const [name, setName] = useState(editing?.name ?? editing?.label ?? '');
  const [meters, setMeters] = useState(
    editing?.meters != null ? String(editing.meters) : '',
  );
  const [unit, setUnit] = useState(editing?.unit ?? 'un');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [saving, setSaving] = useState(false);
  const labels: Record<CatalogKind, string> = {
    stair_types: 'Nome do tipo de escada',
    stair_sizes: 'Nome da medida',
    materials: 'Nome do material',
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return report('Informe o nome.');
    const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
    if (
      kind === 'materials' &&
      existing.some(
        (x) => x.id !== editing?.id && norm(x.name || '') === norm(clean),
      )
    )
      return report('Já existe um material com esse nome.');
    const repeat = again(event);
    setSaving(true);
    report('');
    const payload =
      kind === 'stair_sizes'
        ? { label: clean, meters: Number(meters) || 0 }
        : kind === 'materials'
          ? { name: clean, unit, description }
          : { name: clean };
    try {
      if (demoMode) {
        if (editing?.id) await demoUpdate(kind, editing.id, payload);
        else await demoSave(kind, payload);
      } else {
        const table = supabase.from(kind);
        const result = await (
          editing?.id
            ? table.update(payload).eq('id', editing.id)
            : table.insert(payload)
        )
          .select('id')
          .single();
        if (result.error)
          return report(
            result.error.code === '23505'
              ? 'Este cadastro já existe.'
              : 'Falha ao salvar. Confira os campos.',
          );
      }
      if (!repeat) return onSaved();
      refresh();
      notify('Cadastro salvo. Nova cópia pronta.');
      setName(copyName(clean));
      next(round + 1);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      key={round}
      title={
        editing?.id
          ? 'Editar cadastro'
          : editing || round
            ? 'Duplicar cadastro'
            : 'Novo cadastro'
      }
      subtitle="Adicione um item para usar nos seus próximos orçamentos."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <label>
          {labels[kind]}
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Digite aqui"
            required
          />
        </label>
        {kind === 'stair_sizes' && (
          <label>
            Medida em metros
            <input
              type="number"
              min="0"
              step="0.01"
              value={meters}
              onChange={(event) => setMeters(event.target.value)}
              placeholder="Ex.: 3,50"
            />
          </label>
        )}
        {kind === 'materials' && (
          <>
            <label>
              Unidade de medida
              <input
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
                placeholder="un, m, kg..."
              />
            </label>
            <label>
              Descrição (medidas, acabamento)
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ex.: Degraus maciços em madeira tauari com 4 cm de espessura. Medidas conforme projeto."
                rows={3}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <ModalActions
          onClose={onClose}
          saving={saving}
          editing={!!editing?.id}
          repeat={!editing?.id}
          caption={kind === 'materials' ? 'Salvar novo material' : undefined}
        />
      </form>
    </ModalShell>
  );
}

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="modal-backdrop">
      <div className="modal-card" role="dialog" aria-label={title}>
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="icon-button" aria-label="Fechar" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function ModalActions({
  repeat,
  caption,
  onClose,
  saving,
  editing,
  disabled,
}: {
  repeat?: boolean;
  caption?: string;
  disabled?: boolean;
  onClose: () => void;
  saving: boolean;
  editing?: boolean;
}) {
  return (
    <div className="modal-actions">
      <button type="button" className="outline-button" onClick={onClose}>
        Cancelar
      </button>
      <button className="primary-button" disabled={saving || disabled}>
        {saving
          ? 'Salvando...'
          : editing
            ? 'Salvar alterações'
            : caption || 'Salvar cadastro'}{' '}
        <Check size={16} />
      </button>
      {repeat && <Repeat disabled={saving || disabled} />}
    </div>
  );
}
function EmptyState({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="empty-state">
      <span>{icon}</span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

export default App;

const kinds = [
  'Visita técnica',
  'Visita para orçamento',
  'Execução de obra',
  'Entrega de obra',
  'Retorno / Manutenção',
  'Compromisso interno',
];
const states = [
  'Agendado',
  'Confirmado',
  'Em andamento',
  'Concluído',
  'Reagendado',
  'Cancelado',
];
const hues = ['#2563c9', '#c55a0b', '#7540bc', '#098255', '#946900', '#586475'];
const weekNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const months = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
type Visit = {
  id: string;
  kind: number;
  status: number;
  client_id: string | null;
  budget_id: string | null;
  first_day: string;
  last_day: string;
  starts: string;
  ends: string;
  all_day: boolean;
  site: Site & { use_customer?: boolean };
  notes: string;
  reminder: number;
};
function newVisit(day: string): Visit {
  return {
    id: '',
    kind: 0,
    status: 0,
    client_id: null,
    budget_id: null,
    first_day: day,
    last_day: day,
    starts: '08:00',
    ends: '09:00',
    all_day: false,
    site: siteOf(),
    notes: '',
    reminder: 60,
  };
}
const activeVisit = (e: Visit) => e.status !== 3 && e.status !== 5;
const during = (e: Visit, a: string, b = a) =>
  e.first_day <= b && e.last_day >= a;
const startTime = (e: Visit) => (e.all_day ? '00:00' : e.starts.slice(0, 5));
const endTime = (e: Visit) => (e.all_day ? '24:00' : e.ends.slice(0, 5));
const visitTime = (e: Visit) =>
  e.all_day ? 'Dia inteiro' : startTime(e) + ' – ' + endTime(e);
const stamp = (day: string, time: string) =>
  Date.parse(day + 'T' + time.slice(0, 5) + ':00-03:00');
const late = (e: Visit, now: number) =>
  activeVisit(e) && stamp(e.last_day, endTime(e)) <= now;
const visitDates = (e: Visit) =>
  displayDay(e.first_day) +
  (e.last_day === e.first_day ? '' : ' a ' + displayDay(e.last_day));
const dayOfWeek = (date: string) => new Date(date + 'T12:00Z').getUTCDay();
const monthStart = (yr: number, mon: number) =>
  new Date(Date.UTC(yr, mon, 1)).toISOString().slice(0, 10);
const daysFrom = (d: string, n: number) =>
  Array.from({ length: n }, (_, i) => dueDay(d, i));
function useSchedule(
  owner: string | undefined,
  demo: boolean,
  clients: Client[],
  budgets: Budget[],
) {
  const [events, setEvents] = usePreviewState<Visit[]>('Events', []);
  const [draft, edit] = useState<Visit | null>(null);
  const [selected, inspect] = useState<Visit | null>(null);
  const [offer, ask] = useState<Budget | null>(null);
  const [busy, wait] = useState(false);
  const [error, report] = useState('');
  const [loadError, fail] = useState(false);
  const [now, tick] = useState(Date.now);
  const [date, pick] = useState(() => dayBR());
  const [mode, view] = useState('Mês');
  const [filter, filterBy] = useState(-1);
  const today = dayBR(new Date(now).toISOString());
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (demo) return;
    let alive = true;
    setEvents([]);
    edit(null);
    inspect(null);
    ask(null);
    if (!owner) return;
    void readBatches<Visit>((offset) =>
      supabase
        .from('appointments')
        .select<string, Visit>('*', { count: 'exact' })
        .order('first_day')
        .order('id')
        .range(offset, offset + 499),
    ).then(({ data, error }) => {
      if (!alive) return;
      fail(!!error);
      if (!error) setEvents(data);
    });
    return () => {
      alive = false;
    };
  }, [owner, demo, setEvents]);
  const sorted = [...events].sort((a, b) =>
    (a.first_day + startTime(a)).localeCompare(b.first_day + startTime(b)),
  );
  const reminders = sorted.filter(
    (e) =>
      activeVisit(e) &&
      e.reminder > 0 &&
      now >= stamp(e.first_day, startTime(e)) - e.reminder * 60000 &&
      now < stamp(e.first_day, startTime(e)),
  );
  const client = (e: Visit) => clients.find((c) => c.id === e.client_id);
  const quote = (e: Visit) => budgets.find((b) => b.id === e.budget_id);
  const name = (e: Visit) => client(e)?.name || e.notes || kinds[e.kind];
  function open(e: Visit) {
    report('');
    inspect(null);
    edit(e);
  }
  function book(b: Budget) {
    ask(null);
    open({
      ...newVisit(today),
      kind: 2,
      ends: '17:00',
      budget_id: b.id,
      client_id: b.client_id || null,
      site: siteOf(b.job_address ?? clients.find((c) => c.id === b.client_id)),
    });
  }
  async function save(e: Visit, stay = false) {
    if (busy) return;
    if (e.first_day > e.last_day || startTime(e) >= endTime(e)) {
      report('Confira as datas e o horário final.');
      return;
    }
    const collision = events.find(
      (x) =>
        x.id !== e.id &&
        activeVisit(x) &&
        during(x, e.first_day, e.last_day) &&
        startTime(e) < endTime(x) &&
        endTime(e) > startTime(x),
    );
    const original = events.find((x) => x.id === e.id);
    const changed =
      !original ||
      !activeVisit(original) ||
      visitDates(original) !== visitDates(e) ||
      visitTime(original) !== visitTime(e);
    if (
      changed &&
      activeVisit(e) &&
      collision &&
      !window.confirm(
        'Conflito com ' +
          name(collision) +
          ' · ' +
          visitDates(collision) +
          ' · ' +
          visitTime(collision) +
          '. Salvar mesmo assim?',
      )
    )
      return;
    wait(true);
    report('');
    try {
      let saved = { ...e, id: e.id || uid() };
      if (!demo) {
        const payload = {
          kind: e.kind,
          status: e.status,
          starts: e.starts,
          ends: e.ends,
          first_day: e.first_day,
          last_day: e.last_day,
          site: e.site,
          all_day: e.all_day,
          client_id: e.client_id,
          budget_id: e.budget_id,
          notes: e.notes,
          reminder: e.reminder,
        };
        const table = supabase.from('appointments');
        const { data, error } = await (
          e.id ? table.update(payload).eq('id', e.id) : table.insert(payload)
        )
          .select()
          .single();
        if (error || !data) throw error;
        saved = data as Visit;
      }
      setEvents((old) => [...old.filter((x) => x.id !== saved.id), saved]);
      edit(null);
      inspect(null);
      if (!stay) {
        pick(saved.first_day);
        filterBy(-1);
      }
      tick(Date.now());
    } catch {
      report(
        'Não foi possível salvar. Confira a conexão, o cliente e o orçamento.',
      );
    } finally {
      wait(false);
    }
  }
  async function remove(e: Visit) {
    if (
      !window.confirm(
        'Excluir este agendamento definitivamente? Para preservar o histórico, use o status Cancelado.',
      )
    )
      return;
    wait(true);
    try {
      if (!demo) {
        const { error } = await supabase
          .from('appointments')
          .delete()
          .eq('id', e.id)
          .select('id')
          .single();
        if (error) throw error;
      }
      setEvents((old) => old.filter((x) => x.id !== e.id));
      inspect(null);
    } catch {
      report('Falha ao excluir o agendamento.');
    } finally {
      wait(false);
    }
  }
  return {
    remove,
    sorted,
    clients,
    budgets,
    now,
    today,
    date,
    pick,
    mode,
    view,
    filter,
    filterBy,
    offer,
    ask,
    book,
    reminders,
    client,
    quote,
    name,
    draft,
    edit,
    open,
    selected,
    inspect,
    save,
    busy,
    error,
    report,
    loadError,
  };
}
type Schedule = ReturnType<typeof useSchedule>;

function VisitList({
  s,
  rows,
  compact = false,
}: {
  s: Schedule;
  rows: Visit[];
  compact?: boolean;
}) {
  return (
    <div className="ag-list">
      {!rows.length && (
        <p className="ag-empty">Nenhum compromisso neste período.</p>
      )}
      {rows.map((e) => (
        <button
          key={e.id}
          onClick={() => {
            s.report('');
            s.inspect(e);
          }}
        >
          <i style={{ background: hues[e.kind] }} />
          <span>
            <strong>{s.name(e)}</strong>
            <small>
              {kinds[e.kind]} ·{' '}
              {compact ? displayDay(e.first_day).slice(0, 5) + ' · ' : ''}
              {visitTime(e)}
            </small>
            {!compact && <small>{addressOf(e.site)}</small>}
          </span>
          <em className={late(e, s.now) ? 'overdue' : ''}>
            {late(e, s.now) ? 'Atrasado' : states[e.status]}
          </em>
        </button>
      ))}
    </div>
  );
}
function DiaryHome({ s, go }: { s: Schedule; go: () => void }) {
  const blocks: [string, Visit[]][] = [
    [
      'Agenda de hoje',
      s.sorted
        .filter((e) => during(e, s.today) && e.status !== 5)
        .sort((a, b) => startTime(a).localeCompare(startTime(b))),
    ],
    [
      'Próximos compromissos',
      s.sorted.filter((e) => activeVisit(e) && e.first_day > s.today),
    ],
    [
      'Obras em andamento',
      s.sorted.filter((e) => e.kind === 2 && e.status === 2),
    ],
    ['Compromissos atrasados', s.sorted.filter((e) => late(e, s.now))],
  ];
  return (
    <>
      <div className="ag-row ag-intro">
        <h2>Agenda · {displayDay(s.today)}</h2>
        <button className="text-button" onClick={go}>
          Ver calendário <ChevronRight size={16} />
        </button>
      </div>
      <div className="ag-home">
        {blocks.map(([title, rows]) => (
          <section key={title} className="surface-panel">
            <h3>
              {title} <small>{rows.length}</small>
            </h3>
            <VisitList s={s} rows={rows.slice(0, 5)} compact />
            {rows.length > 5 && (
              <button className="text-button" onClick={go}>
                Ver agenda
              </button>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
function PeriodVisits({
  s,
  rows,
  period,
}: {
  s: Schedule;
  rows: Visit[];
  period: string;
}) {
  const { sortCol, sortDir, toggle } = useSort('date');
  const value = (e: Visit) => {
    switch (sortCol) {
      case 'name':
        return s.name(e);
      case 'type':
        return kinds[e.kind];
      case 'status':
        return states[e.status];
      default:
        return e.first_day + startTime(e);
    }
  };
  const sorted = [...rows].sort(
    (a, b) =>
      value(a).localeCompare(value(b), 'pt-BR', {
        numeric: true,
        sensitivity: 'base',
      }) * (sortDir === 'asc' ? 1 : -1),
  );
  const pager = usePagination(
    sorted,
    'agenda',
    [period, s.filter, sortCol, sortDir],
    10,
  );

  return (
    <section className="surface-panel month-visits">
      <h2>Agendamentos · {period}</h2>
      {s.error && !s.draft && !s.selected && <p role="alert">{s.error}</p>}
      {!rows.length ? (
        <p>Nenhum compromisso neste período com os filtros atuais.</p>
      ) : (
        <>
          <div className="table-wrap" ref={pager.table}>
            <table className="ops-table">
              <thead>
                <tr>
                  <SortHeader
                    label="Data e horário"
                    column="date"
                    sortCol={sortCol}
                    sortDir={sortDir}
                    onSort={toggle}
                  />
                  <SortHeader
                    label="Cliente ou compromisso"
                    column="name"
                    sortCol={sortCol}
                    sortDir={sortDir}
                    onSort={toggle}
                  />
                  <SortHeader
                    label="Tipo"
                    column="type"
                    sortCol={sortCol}
                    sortDir={sortDir}
                    onSort={toggle}
                  />
                  <SortHeader
                    label="Status"
                    column="status"
                    sortCol={sortCol}
                    sortDir={sortDir}
                    onSort={toggle}
                  />
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {pager.items.map((e) => {
                  const quote = s.quote(e);
                  return (
                    <tr key={e.id}>
                      <td>
                        {visitDates(e)}
                        <small>{visitTime(e)}</small>
                      </td>
                      <td>
                        <strong>{s.name(e)}</strong>
                        <small>
                          {[
                            quote && '#' + quoteCode(quote.quote_number),
                            e.site?.neighborhood,
                            e.site?.city,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </td>
                      <td style={{ color: hues[e.kind] }}>{kinds[e.kind]}</td>
                      <td>
                        <span
                          className={
                            'ops-status ' +
                            (late(e, s.now)
                              ? 'warn'
                              : e.status === 3
                                ? 'done'
                                : '')
                          }
                        >
                          {states[e.status]}
                          {late(e, s.now) ? ' · Atrasado' : ''}
                        </span>
                      </td>
                      <td>
                        <div className="ops-actions">
                          <button
                            title="Visualizar"
                            aria-label="Visualizar"
                            onClick={() => {
                              s.report('');
                              s.inspect(e);
                            }}
                          >
                            <Eye />
                          </button>
                          <button
                            title="Editar"
                            aria-label="Editar"
                            disabled={s.busy}
                            onClick={() => s.open(e)}
                          >
                            <Pencil />
                          </button>
                          <button
                            title="Duplicar"
                            aria-label="Duplicar"
                            disabled={s.busy}
                            onClick={() =>
                              s.open({
                                ...e,
                                id: '',
                                status: 0,
                                site: { ...e.site },
                              })
                            }
                          >
                            <Copy />
                          </button>
                          {e.status !== 5 && (
                            <button
                              className={
                                e.status === 3 ? 'ops-reopen' : 'ops-finish'
                              }
                              title={
                                e.status === 3
                                  ? 'Desconcluir e voltar a Agendado'
                                  : 'Concluir'
                              }
                              aria-label={
                                e.status === 3 ? 'Desconcluir' : 'Concluir'
                              }
                              disabled={s.busy}
                              onClick={() =>
                                void s.save(
                                  { ...e, status: e.status === 3 ? 0 : 3 },
                                  true,
                                )
                              }
                            >
                              {e.status === 3 ? <X /> : <Check />}
                            </button>
                          )}
                          <button
                            className="ops-delete"
                            title="Excluir"
                            aria-label="Excluir"
                            disabled={s.busy}
                            onClick={() => {
                              s.report('');
                              void s.remove(e);
                            }}
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pager.footer}
        </>
      )}
    </section>
  );
}
function Agenda({ s }: { s: Schedule }) {
  const { mode, date, today } = s;
  const year = Number(date.slice(0, 4)),
    month = Number(date.slice(5, 7)) - 1;
  const first = monthStart(year, month),
    last = dueDay(monthStart(year, month + 1), -1);
  const sunday = dueDay(date, -dayOfWeek(date));
  const from =
    mode === 'Ano'
      ? year + '-01-01'
      : mode === 'Mês'
        ? first
        : mode === 'Semana'
          ? sunday
          : date;
  const to =
    mode === 'Ano'
      ? year + '-12-31'
      : mode === 'Mês'
        ? last
        : mode === 'Semana'
          ? dueDay(sunday, 6)
          : date;
  const title =
    mode === 'Ano'
      ? year
      : mode === 'Mês'
        ? months[month] + ' ' + year
        : mode === 'Semana'
          ? displayDay(from) + ' – ' + displayDay(to)
          : weekNames[dayOfWeek(date)] + ', ' + displayDay(date);
  const matches = (e: Visit, k: number) =>
    k < 0 || (k === 3 ? e.status === 3 : e.kind === k && activeVisit(e));
  const rows = s.sorted.filter((e) => during(e, from, to));
  const visible = rows.filter((e) => matches(e, s.filter));
  const onDay = (d: string) =>
    visible
      .filter((e) => during(e, d))
      .sort((a, b) => startTime(a).localeCompare(startTime(b)));
  function navigate(n: number) {
    s.pick(
      mode === 'Ano'
        ? monthStart(year + n, month)
        : mode === 'Mês'
          ? monthStart(year, month + n)
          : dueDay(date, n * (mode === 'Semana' ? 7 : 1)),
    );
  }
  function day(d: string) {
    s.pick(d);
    s.view('Dia');
  }
  return (
    <>
      <PageIntro
        eyebrow="Planejamento"
        title="Agenda"
        action={
          <button
            className="primary-button"
            onClick={() => s.open(newVisit(date))}
          >
            <Plus size={17} /> Novo agendamento
          </button>
        }
      />
      <div className="ag-count">
        {[
          'Visitas técnicas',
          'Orçamentos presenciais',
          'Obras agendadas',
          'Concluídos',
        ].map((label, k) => (
          <button
            key={label}
            style={{ borderLeftColor: hues[k] }}
            aria-pressed={s.filter === k}
            onClick={() => s.filterBy(s.filter === k ? -1 : k)}
          >
            {label}
            <strong>{rows.filter((e) => matches(e, k)).length}</strong>
          </button>
        ))}
      </div>
      <section className="surface-panel ag-panel">
        <div className="ag-row">
          <div className="ag-row">
            <button
              className="icon-button"
              aria-label="Anterior"
              onClick={() => navigate(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <h2>{title}</h2>
            <button
              className="icon-button"
              aria-label="Próximo"
              onClick={() => navigate(1)}
            >
              <ChevronRight size={18} />
            </button>
            <button
              className="outline-button small"
              onClick={() => {
                s.pick(today);
                s.filterBy(-1);
              }}
            >
              Hoje
            </button>
          </div>
          <div className="ag-tabs">
            {['Ano', 'Mês', 'Semana', 'Dia'].map((v) => (
              <button
                key={v}
                aria-pressed={mode === v}
                onClick={() => s.view(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div className="ag-key">
          {kinds.map((k, i) => (
            <span key={k}>
              <i style={{ background: hues[i] }} />
              {k}
            </span>
          ))}
          {s.filter >= 0 && (
            <button className="text-button" onClick={() => s.filterBy(-1)}>
              Limpar filtro
            </button>
          )}
        </div>
        {mode === 'Ano' && (
          <div className="ag-year">
            {months.map((m, i) => {
              const start = monthStart(year, i),
                end = dueDay(monthStart(year, i + 1), -1);
              const list = visible.filter((e) => during(e, start, end));
              return (
                <button
                  key={m}
                  onClick={() => {
                    s.pick(duringMonth(start, today) ? today : start);
                    s.view('Mês');
                  }}
                >
                  <strong>{m}</strong>
                  <small>{list.length} compromisso(s)</small>
                  <div>
                    {daysFrom(start, Number(end.slice(-2))).map((d) => (
                      <i
                        key={d}
                        style={{
                          background: list.some(
                            (e) => activeVisit(e) && during(e, d),
                          )
                            ? '#be2835'
                            : '#eeeae7',
                        }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {mode === 'Mês' && (
          <div className="ag-month">
            {weekNames.map((n) => (
              <b key={n}>{n}</b>
            ))}
            {daysFrom(
              dueDay(first, -dayOfWeek(first)),
              Math.ceil((dayOfWeek(first) + Number(last.slice(-2))) / 7) * 7,
            ).map((d) => {
              const list = onDay(d);
              return d < first || d > last ? (
                <div key={d} className="ag-blank" />
              ) : (
                <div
                  key={d}
                  onClick={(ev) => {
                    if (ev.target === ev.currentTarget) day(d);
                  }}
                  className={d === today ? 'ag-today' : ''}
                >
                  <button
                    className="ag-num"
                    aria-label={'Ver dia ' + displayDay(d)}
                    onClick={() => day(d)}
                  >
                    {Number(d.slice(-2))}
                  </button>
                  <button
                    className="ag-add"
                    aria-label={'Agendar em ' + displayDay(d)}
                    onClick={() => s.open(newVisit(d))}
                  >
                    +
                  </button>
                  {list.slice(0, 3).map((e) => (
                    <button
                      key={e.id}
                      title={
                        kinds[e.kind] +
                        ' · ' +
                        s.name(e) +
                        ' · ' +
                        states[e.status]
                      }
                      aria-label={
                        kinds[e.kind] + ' ' + s.name(e) + ' ' + displayDay(d)
                      }
                      className={
                        'ag-item ' + (e.status === 5 ? 'cancelled' : '')
                      }
                      style={{ color: hues[e.kind] }}
                      onClick={() => {
                        s.report('');
                        s.inspect(e);
                      }}
                    >
                      <span>{e.all_day ? 'Dia' : startTime(e)} </span>
                      {s.name(e)}
                    </button>
                  ))}
                  {list.length > 3 && (
                    <button className="ag-more" onClick={() => day(d)}>
                      +{list.length - 3}
                    </button>
                  )}
                  {!list.length && (
                    <button
                      className="ag-free"
                      aria-label={'Abrir dia ' + displayDay(d)}
                      onClick={() => day(d)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
        {(mode === 'Semana' || mode === 'Dia') &&
          daysFrom(from, mode === 'Dia' ? 1 : 7).map((d) => (
            <div className="ag-day" key={d}>
              <div className="ag-row">
                <button className="text-button" onClick={() => day(d)}>
                  {weekNames[dayOfWeek(d)]} · {displayDay(d)}
                </button>
                <button
                  className="outline-button small"
                  onClick={() => s.open(newVisit(d))}
                >
                  + Agendar
                </button>
              </div>
              <VisitList s={s} rows={onDay(d)} />
            </div>
          ))}
      </section>
      <PeriodVisits s={s} rows={visible} period={String(title)} />
    </>
  );
}
function duringMonth(a: string, b: string) {
  return a.slice(0, 7) === b.slice(0, 7);
}
function QuoteLookup({
  choices,
  clients,
  linked,
  disabled,
  link,
}: {
  choices: Budget[];
  clients: Client[];
  linked?: Budget;
  disabled: boolean;
  link: (id: string) => void;
}) {
  const [query, search] = useState('');
  const [open, toggle] = useState(false);
  const [active, highlight] = useState(0);
  const [limit, expand] = useState(20);
  const people = useMemo(
    () => new Map(clients.map((c) => [c.id, c])),
    [clients],
  );
  const name = (b: Budget) =>
    people.get(b.client_id || '')?.name || clientName(b);
  const term = fold(query);
  const digits = term.replace(/\D/g, '');
  const numberOnly = /^#?\d+$/.test(term);
  const results = choices.filter((b) => {
    const c = people.get(b.client_id || '');
    if (!term) return true;
    if (term.startsWith('#'))
      return numberOnly && Number(digits) === Number(b.quote_number);
    return (
      (numberOnly && quoteCode(b.quote_number).includes(term)) ||
      (!!digits &&
        !/[a-z]/.test(term) &&
        c?.cpf_cnpj?.replace(/\D/g, '').includes(digits)) ||
      fold(name(b)).includes(term)
    );
  });
  if (numberOnly)
    results.sort(
      (a, b) =>
        Number(Number(b.quote_number) === Number(digits)) -
        Number(Number(a.quote_number) === Number(digits)),
    );
  const visible = results.slice(0, Math.max(limit, active + 1));
  function reset() {
    search('');
    highlight(0);
    expand(20);
    toggle(false);
  }
  function select(id: string) {
    link(id);
    reset();
  }
  useEffect(() => {
    if (open)
      document
        .getElementById('visit-quote-' + active)
        ?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);
  return (
    <div
      className="visit-lookup"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) reset();
      }}
    >
      <label htmlFor="visit-quote">Orçamento vinculado (opcional)</label>
      <div className="quote-search">
        <Search size={17} />
        <input
          id="visit-quote"
          disabled={disabled}
          role="combobox"
          aria-expanded={open}
          aria-controls="visit-options"
          aria-autocomplete="list"
          aria-activedescendant={
            open && visible[active] ? 'visit-quote-' + active : undefined
          }
          autoComplete="off"
          placeholder="Nº do orçamento, nome ou CPF/CNPJ"
          value={
            linked && !open
              ? '#' +
                quoteCode(linked.quote_number) +
                ' · ' +
                name(linked) +
                ' · ' +
                linked.status
              : query
          }
          onFocus={() => toggle(true)}
          onClick={() => toggle(true)}
          onChange={(e) => {
            search(e.target.value);
            highlight(0);
            expand(20);
            toggle(true);
            document.getElementById('visit-options')?.scrollTo(0, 0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.preventDefault();
              e.stopPropagation();
              reset();
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              toggle(true);
              highlight(
                Math.max(
                  0,
                  Math.min(
                    results.length - 1,
                    active + (e.key === 'ArrowDown' ? 1 : -1),
                  ),
                ),
              );
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (open && visible[active]) select(visible[active].id);
              else toggle(true);
            }
          }}
        />
        {linked && (
          <button
            type="button"
            disabled={disabled}
            title="Remover vínculo"
            aria-label="Remover vínculo"
            onClick={() => select('')}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {open && (
        <div
          id="visit-options"
          className="quote-results"
          role="listbox"
          aria-label="Orçamentos encontrados"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (
              visible.length < results.length &&
              el.scrollTop + el.clientHeight >= el.scrollHeight - 75
            )
              expand(visible.length + 20);
          }}
        >
          {visible.map((b, i) => (
            <button
              type="button"
              key={b.id}
              id={'visit-quote-' + i}
              role="option"
              tabIndex={-1}
              aria-selected={active === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(b.id)}
            >
              <span>
                <strong>
                  #{quoteCode(b.quote_number)} · {name(b)}
                </strong>
                <small>
                  {b.status} · {displayDay(dayBR(b.created_at))} ·{' '}
                  {money(b.total)}
                </small>
              </span>
            </button>
          ))}
          {!results.length && (
            <p role="status">
              Nenhum orçamento encontrado. Confira a busca e o cliente
              selecionado.
            </p>
          )}
          {visible.length < results.length && (
            <p>
              Exibindo {visible.length} de {results.length}. Role para ver mais.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
function VisitForm({ s, initial }: { s: Schedule; initial: Visit }) {
  const [e, set] = useState(initial);
  const [custom, setCustom] = useState(
    ![0, 60, 1440, 2880].includes(initial.reminder),
  );
  const originalClient = s.client(initial);
  const matchesCustomer = (site: Site, c?: Client) =>
    !!c?.street?.trim() && addressOf(site) === addressOf(c);
  const [same, setSame] = useState(
    () =>
      initial.kind !== 5 &&
      initial.site.use_customer !== false &&
      matchesCustomer(initial.site, originalClient) &&
      (initial.id !== '' || s.quote(initial)?.same_address !== false),
  );
  const [form, setForm] = useState(() =>
    same ? siteOf(s.quote(initial)?.job_address) : siteOf(initial.site),
  );
  const { change, lookup, notice, loading, cepInput, numberInput } = usePostal(
    form,
    setForm,
  );
  const patch = (data: Partial<Visit>) => {
    s.report('');
    set({ ...e, ...data });
  };
  const close = () => {
    if (!s.busy) s.edit(null);
  };
  const choices = s.budgets.filter(
    (b) => !e.client_id || b.client_id === e.client_id,
  );
  const linked = s.quote(e);
  const customer = s.client(e);
  function link(id: string) {
    if (!id) {
      patch({ budget_id: null });
      return;
    }
    const b = s.budgets.find((x) => x.id === id);
    const cid = b?.client_id ?? e.client_id;
    patch({ budget_id: b?.id ?? null, client_id: cid });
    const target = s.clients.find((c) => c.id === cid);
    const address = siteOf(b?.job_address ?? target);
    setSame(b?.same_address !== false && matchesCustomer(address, target));
    setForm(siteOf(b?.job_address));
  }
  return (
    <ModalShell
      title={e.id ? 'Editar agendamento' : 'Novo agendamento'}
      subtitle="Escadas Gomes · Agenda única em horário de Brasília"
      onClose={close}
    >
      <form
        className="ag-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!e.client_id && e.kind !== 5) {
            s.report('Selecione o cliente.');
            return;
          }
          const moved =
            e.id &&
            (initial.first_day !== e.first_day ||
              initial.last_day !== e.last_day ||
              startTime(initial) !== startTime(e) ||
              endTime(initial) !== endTime(e));
          void s.save({
            ...e,
            site: { ...siteOf(same ? customer : form), use_customer: same },
            status:
              moved && e.status === initial.status && activeVisit(e)
                ? 4
                : e.status,
          });
        }}
      >
        <div className="form-grid">
          <label>
            Compromisso
            <select
              disabled={loading}
              value={e.kind}
              onChange={(ev) =>
                (() => {
                  const kind = +ev.target.value;
                  patch(
                    kind === 5
                      ? { kind, client_id: null, budget_id: null }
                      : { kind },
                  );
                  if (kind === 5) {
                    setSame(false);
                    setForm(siteOf());
                  }
                })()
              }
            >
              {kinds.map((k, i) => (
                <option key={k} value={i}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select
              value={e.status}
              onChange={(ev) => patch({ status: +ev.target.value })}
            >
              {states.map((k, i) => (
                <option key={k} value={i}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        </div>
        {e.kind !== 5 && (
          <>
            <BudgetCustomer
              budgets={s.budgets}
              clients={s.clients}
              value={e.client_id || ''}
              choose={(id) => {
                if (e.client_id !== id) {
                  if (loading) {
                    s.report(
                      'Aguarde a busca do CEP antes de trocar de cliente.',
                    );
                    return;
                  }
                  patch({ client_id: id, budget_id: null });
                  setSame(!!s.clients.find((c) => c.id === id)?.street?.trim());
                  setForm(siteOf());
                }
              }}
            />
            <QuoteLookup
              key={e.client_id || 'all'}
              choices={choices}
              clients={s.clients}
              linked={linked}
              disabled={loading || s.busy}
              link={link}
            />
            {linked && (
              <p className="form-hint">
                {stairName(linked)} · {sizeLabel(linked)} ·{' '}
                {money(linked.total)}
              </p>
            )}
            {!customer && !s.clients.length && (
              <p>Cadastre um cliente antes de agendar a visita.</p>
            )}
          </>
        )}
        <div className="form-grid ag-dates">
          <label>
            Data inicial
            <input
              type="date"
              required
              value={e.first_day}
              onChange={(ev) =>
                patch({
                  first_day: ev.target.value,
                  last_day:
                    e.first_day === e.last_day || e.last_day < ev.target.value
                      ? ev.target.value
                      : e.last_day,
                })
              }
            />
          </label>
          <label>
            Data final
            <input
              type="date"
              required
              min={e.first_day}
              value={e.last_day}
              onChange={(ev) => patch({ last_day: ev.target.value })}
            />
          </label>
          {!e.all_day && (
            <>
              <label>
                Início
                <input
                  type="time"
                  required
                  value={e.starts.slice(0, 5)}
                  onChange={(ev) => patch({ starts: ev.target.value })}
                />
              </label>
              <label>
                Fim
                <input
                  type="time"
                  required
                  value={e.ends.slice(0, 5)}
                  onChange={(ev) => patch({ ends: ev.target.value })}
                />
              </label>
            </>
          )}
        </div>
        <label className="site-switch">
          <input
            type="checkbox"
            checked={e.all_day}
            onChange={(ev) => patch({ all_day: ev.target.checked })}
          />
          Dia inteiro
        </label>
        {e.first_day !== e.last_day && (
          <small>O mesmo horário será reservado em cada dia do período.</small>
        )}
        <div className="form-grid">
          <label>
            Lembrete no sistema
            <select
              value={custom ? -1 : e.reminder}
              onChange={(ev) => {
                setCustom(ev.target.value === '-1');
                patch({
                  reminder: ev.target.value === '-1' ? 30 : +ev.target.value,
                });
              }}
            >
              <option value="0">Sem lembrete</option>
              <option value="60">1 hora antes</option>
              <option value="1440">1 dia antes</option>
              <option value="2880">2 dias antes</option>
              <option value="-1">Personalizado</option>
            </select>
          </label>
          {custom && (
            <label>
              Minutos antes
              <input
                type="number"
                required
                min="1"
                max="525600"
                value={e.reminder || ''}
                onChange={(ev) => patch({ reminder: +ev.target.value })}
              />
            </label>
          )}
        </div>
        <section className="visit-site">
          <h3>Endereço do compromisso</h3>
          {e.kind !== 5 && (
            <label className="site-switch">
              <input
                type="checkbox"
                disabled={loading || !customer?.street?.trim()}
                checked={same}
                onChange={(ev) => setSame(ev.target.checked)}
              />
              Usar o endereço do cliente
            </label>
          )}
          {customer && !customer.street?.trim() && (
            <small>O cadastro não tem rua. Informe o endereço abaixo.</small>
          )}
          {same ? (
            <p>{addressOf(customer)}</p>
          ) : (
            <>
              {linked?.job_address && (
                <button
                  type="button"
                  disabled={loading}
                  className="text-button"
                  onClick={() => setForm(siteOf(linked.job_address))}
                >
                  Usar endereço do orçamento
                </button>
              )}
              <div className="form-grid client-fields">
                <label>
                  CEP
                  <input
                    inputMode="numeric"
                    ref={cepInput}
                    autoComplete="postal-code"
                    placeholder="00000-000"
                    value={form.postal_code}
                    onChange={(event) => void lookup(event.currentTarget)}
                  />
                </label>
                <label>
                  Número
                  <input
                    ref={numberInput}
                    value={form.number}
                    onChange={(event) => change('number', event.target.value)}
                  />
                </label>
                <small className="wide" role="status">
                  {notice}{' '}
                  {!loading &&
                    (notice.startsWith('Falha') ||
                      notice.startsWith('CEP não')) && (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() =>
                          cepInput.current && void lookup(cepInput.current)
                        }
                      >
                        Tentar novamente
                      </button>
                    )}
                </small>
                <label>
                  Rua
                  <input
                    value={form.street}
                    onChange={(event) => change('street', event.target.value)}
                    placeholder="Rua, avenida ou rodovia"
                  />
                </label>
                <label>
                  Bairro
                  <input
                    value={form.neighborhood}
                    onChange={(event) =>
                      change('neighborhood', event.target.value)
                    }
                  />
                </label>
                <label>
                  Cidade
                  <input
                    value={form.city}
                    onChange={(event) => change('city', event.target.value)}
                  />
                </label>
                <label>
                  Estado
                  <input
                    value={form.state}
                    onChange={(event) => change('state', event.target.value)}
                    placeholder="UF"
                  />
                </label>
              </div>
            </>
          )}
        </section>
        <label>
          Observações
          <textarea
            rows={3}
            required={e.kind === 5}
            value={e.notes}
            onChange={(ev) => patch({ notes: ev.target.value })}
            placeholder="Detalhes para a visita ou execução"
          />
        </label>
        {s.error && <p role="alert">{s.error}</p>}
        <div className="modal-actions">
          <button
            type="button"
            className="outline-button"
            disabled={s.busy}
            onClick={close}
          >
            Cancelar
          </button>
          <button className="primary-button" disabled={loading || s.busy}>
            Salvar agendamento
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
function ScheduleOverlay({
  s,
  see,
  create,
}: {
  s: Schedule;
  see: (b: Budget) => void;
  create: (e: Visit) => void;
}) {
  if (s.offer)
    return (
      <ModalShell
        title="Orçamento aprovado"
        subtitle={
          '#' + quoteCode(s.offer.quote_number) + ' · ' + clientName(s.offer)
        }
        onClose={() => s.ask(null)}
      >
        <p>Deseja agendar a execução desta obra?</p>
        <div className="modal-actions">
          <button className="outline-button" onClick={() => s.ask(null)}>
            Agendar depois
          </button>
          <button
            className="primary-button"
            onClick={() => s.offer && s.book(s.offer)}
          >
            Agendar agora
          </button>
        </div>
      </ModalShell>
    );
  if (s.draft) return <VisitForm s={s} initial={s.draft} />;
  const e = s.selected;
  if (!e) return null;
  const c = s.client(e),
    b = s.quote(e),
    address = addressOf(e.site);
  const phone = c?.phone?.replace(/\D/g, '') || '';
  const msg =
    'Olá, ' +
    c?.name +
    '! Aqui é da Escadas Gomes. Podemos confirmar ' +
    kinds[e.kind].toLowerCase() +
    ' em ' +
    visitDates(e) +
    ' (' +
    visitTime(e) +
    ')?';
  const close = () => {
    if (!s.busy) s.inspect(null);
  };
  return (
    <div className="modal-backdrop ag-overlay" onClick={close}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes do compromisso"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="ag-row">
          <strong style={{ color: hues[e.kind] }}>{kinds[e.kind]}</strong>
          <button
            aria-label="Fechar detalhes"
            className="icon-button"
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        <h2>{c?.name || 'Escadas Gomes'}</h2>
        {c && <PersonTags client={c} budgets={s.budgets} />}
        <p>
          {states[e.status]}
          {late(e, s.now) ? ' · Atrasado' : ''}
        </p>
        <section>
          <small>Período</small>
          <strong>{visitDates(e)}</strong>
          <p>{visitTime(e)} · Escadas Gomes</p>
        </section>
        <section>
          <small>
            Local e contato{e.site.use_customer ? ' · Endereço do cliente' : ''}
          </small>
          <strong>{address || 'Endereço não informado'}</strong>
          <p>{c?.phone}</p>
          <div className="kit-actions">
            {address && (
              <a
                className="outline-button small"
                target="_blank"
                rel="noreferrer"
                href={
                  'https://www.google.com/maps/dir/?api=1&destination=' +
                  encodeURIComponent(address)
                }
              >
                Google Maps
              </a>
            )}
            {phone.length >= 10 && (
              <a
                className="outline-button small"
                target="_blank"
                rel="noreferrer"
                href={
                  'https://wa.me/' +
                  (phone.length > 11 ? '' : '55') +
                  phone +
                  '?text=' +
                  encodeURIComponent(msg)
                }
              >
                WhatsApp
              </a>
            )}
          </div>
        </section>
        {b ? (
          <section>
            <small>
              Orçamento #{quoteCode(b.quote_number)} · {b.status}
            </small>
            <strong>
              {stairName(b)} · {sizeLabel(b)}
            </strong>
            <p>{money(b.total)}</p>
            <button
              className="text-button"
              onClick={() => {
                close();
                see(b);
              }}
            >
              Ver orçamento
            </button>
          </section>
        ) : (
          c && (
            <button
              className="outline-button"
              onClick={() => {
                close();
                create(e);
              }}
            >
              Criar orçamento
            </button>
          )
        )}
        {e.notes && (
          <section>
            <small>Observações</small>
            <p>{e.notes}</p>
          </section>
        )}
        {s.error && <p role="alert">{s.error}</p>}
        <div className="kit-actions">
          <button className="outline-button" onClick={() => s.open(e)}>
            Editar
          </button>
          <button
            className="outline-button"
            onClick={() => s.open({ ...e, status: 4 })}
          >
            Reagendar
          </button>
          {activeVisit(e) && (
            <button
              disabled={s.busy}
              className="primary-button"
              onClick={() => void s.save({ ...e, status: 3 })}
            >
              Concluir
            </button>
          )}
        </div>
        <div className="kit-actions">
          {activeVisit(e) && (
            <button
              className="text-button"
              disabled={s.busy}
              onClick={() => void s.save({ ...e, status: 5 })}
            >
              Cancelar compromisso
            </button>
          )}
          <button
            className="outline-button small"
            aria-label="Excluir agendamento"
            title="Excluir agendamento"
            disabled={s.busy}
            onClick={() => void s.remove(e)}
          >
            <Trash2 size={16} /> Excluir
          </button>
        </div>
      </aside>
    </div>
  );
}
