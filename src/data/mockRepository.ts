import type {
  BankAccount,
  CardInstallment,
  CardPurchase,
  CreditCard,
  FinanceDataset,
  HistoricalSnapshot,
  PayableBill,
  SavingsGoal,
  Transaction,
  UserPreferences,
} from '../domain/models.ts';
import { applyCardPurchase, booksFromDataset } from '../utils/financeEngine.ts';

const STORAGE_KEY = 'mybalance_private_dataset_v1';
const CURRENT_SCHEMA_VERSION = 2;
const LOCAL_OWNER_ID = 'owner_personal_demo';

function isoDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString();
}

function dateDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateDaysFromNow(daysAhead: number): string {
  return dateDaysAgo(-daysAhead);
}

/**
 * Generates exclusively fictitious seed data in BRL for Phase 1.
 * No real financial data or bank credentials are used.
 */
export function buildInitialMockDataset(): FinanceDataset {
  const accounts: BankAccount[] = [
    {
      id: 'acc_nubank_cc',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'nubank',
      nickname: 'Nubank Principal',
      type: 'checking',
      balance: 14850.0,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(0),
      notes: 'Conta do dia a dia e pagamentos Pix.',
    },
    {
      id: 'acc_itau_cc',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'itau',
      nickname: 'Itaú Salário',
      type: 'checking',
      balance: 18320.5,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(1),
      notes: 'Recebimento mensal e despesas fixas.',
    },
    {
      id: 'acc_inter_inv',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'inter',
      nickname: 'Inter Investimentos',
      type: 'investment',
      balance: 34650.0,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(2),
      notes: 'CDB liquidez diária e Tesouro Selic.',
    },
    {
      id: 'acc_nubank_inv',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'nubank',
      nickname: 'Caixinha Reserva',
      type: 'investment',
      balance: 22400.0,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(2),
      notes: 'Reserva de emergência com rendimento diário.',
    },
    {
      id: 'acc_caixa_poup',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'caixa',
      nickname: 'Caixa Poupança',
      type: 'savings',
      balance: 9210.0,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(4),
      notes: 'Reserva habitacional e fundo anual.',
    },
    {
      id: 'acc_santander_cc',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'santander',
      nickname: 'Santander Conta',
      type: 'checking',
      balance: 6480.25,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(3),
      notes: 'Débitos automáticos e serviços.',
    },
    {
      id: 'acc_bb_cc',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'bb',
      nickname: 'Banco do Brasil',
      type: 'savings',
      balance: 4190.75,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(6),
      notes: 'Fundo de viagens e planejamento.',
    },
    {
      id: 'acc_mp_wallet',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'mercadopago',
      nickname: 'Mercado Pago',
      type: 'wallet',
      balance: 2845.4,
      currency: 'BRL',
      includeInNetWorth: true,
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(1),
      notes: 'Saldo operacional e cashback.',
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'tx_01',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_itau_cc',
      type: 'income',
      category: 'Salário',
      description: 'Salário mensal',
      amount: 11400.0,
      date: dateDaysAgo(1),
      createdAt: isoDaysAgo(1),
      source: 'manual',
    },
    {
      id: 'tx_02',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_itau_cc',
      type: 'expense',
      category: 'Moradia',
      description: 'Aluguel e condomínio',
      amount: 2850.0,
      date: dateDaysAgo(2),
      createdAt: isoDaysAgo(2),
      source: 'manual',
    },
    {
      id: 'tx_03',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_inter_inv',
      type: 'saving',
      category: 'Investimentos',
      description: 'Aporte Tesouro Selic',
      amount: 2500.0,
      date: dateDaysAgo(3),
      createdAt: isoDaysAgo(3),
      source: 'manual',
    },
    {
      id: 'tx_04',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_nubank_cc',
      type: 'expense',
      category: 'Alimentação',
      description: 'Supermercado do mês',
      amount: 940.8,
      date: dateDaysAgo(4),
      createdAt: isoDaysAgo(4),
      source: 'manual',
    },
    {
      id: 'tx_05',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_nubank_cc',
      type: 'income',
      category: 'Freelance',
      description: 'Consultoria de projeto',
      amount: 3200.0,
      date: dateDaysAgo(6),
      createdAt: isoDaysAgo(6),
      source: 'manual',
    },
    {
      id: 'tx_06',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_santander_cc',
      type: 'expense',
      category: 'Saúde',
      description: 'Plano de saúde e farmácia',
      amount: 685.0,
      date: dateDaysAgo(8),
      createdAt: isoDaysAgo(8),
      source: 'manual',
    },
    {
      id: 'tx_07',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_mp_wallet',
      type: 'expense',
      category: 'Transporte',
      description: 'Combustível e estacionamento',
      amount: 420.5,
      date: dateDaysAgo(10),
      createdAt: isoDaysAgo(10),
      source: 'manual',
    },
    {
      id: 'tx_08',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_nubank_inv',
      type: 'income',
      category: 'Rendimentos',
      description: 'Rendimento mensal CDB',
      amount: 512.4,
      date: dateDaysAgo(12),
      createdAt: isoDaysAgo(12),
      source: 'manual',
    },
    {
      id: 'tx_09',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_nubank_cc',
      type: 'expense',
      category: 'Assinaturas',
      description: 'Internet, celular e streaming',
      amount: 279.9,
      date: dateDaysAgo(14),
      createdAt: isoDaysAgo(14),
      source: 'manual',
    },
    {
      id: 'tx_09b',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_nubank_cc',
      type: 'expense',
      category: 'Assinaturas',
      description: 'Internet, celular e streaming',
      amount: 279.9,
      date: dateDaysAgo(44),
      createdAt: isoDaysAgo(44),
      source: 'manual',
    },
    {
      id: 'tx_10',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_caixa_poup',
      type: 'saving',
      category: 'Reserva de Emergência',
      description: 'Depósito reserva anual',
      amount: 1000.0,
      date: dateDaysAgo(16),
      createdAt: isoDaysAgo(16),
      source: 'manual',
    },
    {
      id: 'tx_11',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_nubank_cc',
      type: 'expense',
      category: 'Lazer',
      description: 'Restaurante e cinema',
      amount: 368.0,
      date: dateDaysAgo(19),
      createdAt: isoDaysAgo(19),
      source: 'manual',
    },
    {
      id: 'tx_12',
      ownerId: LOCAL_OWNER_ID,
      accountId: 'acc_bb_cc',
      type: 'expense',
      category: 'Educação',
      description: 'Curso e livros técnicos',
      amount: 390.0,
      date: dateDaysAgo(22),
      createdAt: isoDaysAgo(22),
      source: 'manual',
    },
  ];

  const bills: PayableBill[] = [
    {
      id: 'bill_luz',
      ownerId: LOCAL_OWNER_ID,
      description: 'Conta de luz',
      amount: 186.4,
      dueDate: dateDaysAgo(3),
      category: 'Moradia',
      kind: 'bill',
      status: 'pending',
      accountId: 'acc_nubank_cc',
      paymentMethod: 'boleto',
      createdAt: isoDaysAgo(10),
    },
    {
      id: 'bill_aluguel',
      ownerId: LOCAL_OWNER_ID,
      description: 'Aluguel de janeiro',
      amount: 2850.0,
      dueDate: dateDaysFromNow(0),
      category: 'Moradia',
      kind: 'bill',
      status: 'pending',
      accountId: 'acc_itau_cc',
      paymentMethod: 'pix',
      createdAt: isoDaysAgo(8),
    },
    {
      id: 'bill_ipva',
      ownerId: LOCAL_OWNER_ID,
      description: 'IPVA · 2ª parcela',
      amount: 420.0,
      dueDate: dateDaysFromNow(12),
      category: 'Transporte',
      kind: 'debt',
      status: 'pending',
      accountId: 'acc_santander_cc',
      paymentMethod: 'boleto',
      createdAt: isoDaysAgo(2),
    },
    {
      id: 'bill_internet',
      ownerId: LOCAL_OWNER_ID,
      description: 'Internet fibra',
      amount: 129.9,
      dueDate: dateDaysAgo(6),
      category: 'Assinaturas',
      kind: 'bill',
      status: 'paid',
      accountId: 'acc_nubank_cc',
      paymentMethod: 'debit',
      paidAt: dateDaysAgo(6),
      createdAt: isoDaysAgo(14),
    },
  ];

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'goal_emergencia',
      ownerId: LOCAL_OWNER_ID,
      name: 'Reserva de Emergência',
      targetAmount: 36000,
      currentAmount: 22400,
      targetDate: '2027-08-30',
      accountId: 'acc_nubank_inv',
      category: 'Segurança',
    },
    {
      id: 'goal_viagem',
      ownerId: LOCAL_OWNER_ID,
      name: 'Viagem Internacional',
      targetAmount: 18000,
      currentAmount: 9210,
      targetDate: '2027-11-15',
      accountId: 'acc_caixa_poup',
      category: 'Estilo de vida',
    },
    {
      id: 'goal_invest',
      ownerId: LOCAL_OWNER_ID,
      name: 'Marco de R$ 50 mil Investidos',
      targetAmount: 50000,
      currentAmount: 34650,
      targetDate: '2027-06-30',
      accountId: 'acc_inter_inv',
      category: 'Patrimônio',
    },
  ];

  // Coherent 12-month financial evolution history (fictitious)
  const history: HistoricalSnapshot[] = [
    { id: 'h01', ownerId: LOCAL_OWNER_ID, monthKey: '2026-01', label: 'Jan', totalNetWorth: 74200, checkingTotal: 25400, savingsTotal: 10200, investmentTotal: 38600, income: 11200, expense: 6450, saved: 2800 },
    { id: 'h02', ownerId: LOCAL_OWNER_ID, monthKey: '2026-02', label: 'Fev', totalNetWorth: 77850, checkingTotal: 27100, savingsTotal: 10650, investmentTotal: 40100, income: 12150, expense: 6820, saved: 3200 },
    { id: 'h03', ownerId: LOCAL_OWNER_ID, monthKey: '2026-03', label: 'Mar', totalNetWorth: 80420, checkingTotal: 28300, savingsTotal: 10920, investmentTotal: 41200, income: 11400, expense: 7180, saved: 2400 },
    { id: 'h04', ownerId: LOCAL_OWNER_ID, monthKey: '2026-04', label: 'Abr', totalNetWorth: 84690, checkingTotal: 30150, savingsTotal: 11340, investmentTotal: 43200, income: 13200, expense: 6390, saved: 3900 },
    { id: 'h05', ownerId: LOCAL_OWNER_ID, monthKey: '2026-05', label: 'Mai', totalNetWorth: 88340, checkingTotal: 31400, savingsTotal: 11890, investmentTotal: 45050, income: 12450, expense: 6710, saved: 3500 },
    { id: 'h06', ownerId: LOCAL_OWNER_ID, monthKey: '2026-06', label: 'Jun', totalNetWorth: 92980, checkingTotal: 33200, savingsTotal: 12180, investmentTotal: 47600, income: 14100, expense: 6940, saved: 4200 },
    { id: 'h07', ownerId: LOCAL_OWNER_ID, monthKey: '2026-07', label: 'Jul', totalNetWorth: 95410, checkingTotal: 34100, savingsTotal: 12360, investmentTotal: 48950, income: 11900, expense: 7380, saved: 2700 },
    { id: 'h08', ownerId: LOCAL_OWNER_ID, monthKey: '2026-08', label: 'Ago', totalNetWorth: 99260, checkingTotal: 35800, savingsTotal: 12560, investmentTotal: 50900, income: 13450, expense: 6620, saved: 3600 },
    { id: 'h09', ownerId: LOCAL_OWNER_ID, monthKey: '2026-09', label: 'Set', totalNetWorth: 102840, checkingTotal: 37400, savingsTotal: 12790, investmentTotal: 52650, income: 12800, expense: 6250, saved: 3800 },
    { id: 'h10', ownerId: LOCAL_OWNER_ID, monthKey: '2026-10', label: 'Out', totalNetWorth: 105690, checkingTotal: 38900, savingsTotal: 12990, investmentTotal: 53800, income: 13100, expense: 6890, saved: 3100 },
    { id: 'h11', ownerId: LOCAL_OWNER_ID, monthKey: '2026-11', label: 'Nov', totalNetWorth: 108910, checkingTotal: 40650, savingsTotal: 13260, investmentTotal: 55000, income: 14280, expense: 6740, saved: 4100 },
    { id: 'h12', ownerId: LOCAL_OWNER_ID, monthKey: '2026-12', label: 'Dez', totalNetWorth: 112946.9, checkingTotal: 42496.15, savingsTotal: 13400.75, investmentTotal: 57050.0, income: 15112.4, expense: 5934.2, saved: 3500 },
  ];

  const preferences: UserPreferences = {
    displayName: 'João',
    hideBalances: false,
    currency: 'BRL',
    defaultPeriod: '6m',
  };

  const creditCards: CreditCard[] = [
    {
      id: 'card_nubank',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'nubank',
      nickname: 'Nubank Roxinho',
      creditLimit: 8500,
      closingDay: 10,
      dueDay: 17,
      paymentAccountId: 'acc_nubank_cc',
      syncSource: 'manual',
      lastUpdatedAt: isoDaysAgo(0),
      notes: 'Limite de crédito não entra no patrimônio positivo.',
    },
    {
      id: 'card_picpay',
      ownerId: LOCAL_OWNER_ID,
      institutionId: 'picpay',
      nickname: 'PicPay Card',
      creditLimit: 3200,
      closingDay: 3,
      dueDay: 10,
      syncedUsedAmount: 1059.5,
      syncedAvailableLimit: 2140.5,
      syncedDueDate: '2027-01-10',
      syncedCloseDate: '2027-01-03',
      syncedBillAmount: 1059.5,
      syncSource: 'open_finance',
      lastUpdatedAt: isoDaysAgo(0),
      notes: 'Cartão Open Finance com limite disponível informado pelo banco.',
    },
  ];

  const seeded = applyCardPurchase(
    booksFromDataset({
      ownerId: LOCAL_OWNER_ID,
      accounts,
      transactions,
      bills,
      creditCards,
      cardPurchases: [],
      cardInstallments: [],
    }),
    {
      cardId: 'card_nubank',
      description: 'Fatura em aberto · compras do ciclo',
      amount: 1240.9,
      installments: 1,
      date: dateDaysAgo(4),
      category: 'Compras',
      createId: (() => {
        let n = 0;
        return (prefix: string) => `${prefix}_nubank_ciclo_${++n}`;
      })(),
    }
  );

  const cardPurchases: CardPurchase[] = seeded.cardPurchases;
  const cardInstallments: CardInstallment[] = seeded.cardInstallments;

  return {
    ownerId: LOCAL_OWNER_ID,
    accounts,
    transactions,
    savingsGoals,
    bills,
    creditCards,
    cardPurchases,
    cardInstallments,
    history,
    preferences,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

export function normalizeFinanceDataset(dataset: FinanceDataset): FinanceDataset {
  return {
    ...dataset,
    bills: dataset.bills ?? [],
    creditCards: dataset.creditCards ?? [],
    cardPurchases: dataset.cardPurchases ?? [],
    cardInstallments: dataset.cardInstallments ?? [],
    schemaVersion: Math.max(dataset.schemaVersion ?? 1, CURRENT_SCHEMA_VERSION),
  };
}

/**
 * Removes any legacy browser storage copy created before the security hardening pass.
 * Financial records are intentionally kept ONLY in JS/React memory in this phase.
 */
export function purgeLegacyBrowserFinancialStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access restrictions
  }
}

/**
 * Loads exclusively fictitious seed data into JS memory.
 * No financial values are ever written to localStorage or sessionStorage.
 */
export function loadFinanceDataset(): FinanceDataset {
  purgeLegacyBrowserFinancialStorage();
  return normalizeFinanceDataset(buildInitialMockDataset());
}

export function clearFinanceDataset(): FinanceDataset {
  purgeLegacyBrowserFinancialStorage();
  return normalizeFinanceDataset(buildInitialMockDataset());
}

export function wipeAllFinancialState(): FinanceDataset {
  purgeLegacyBrowserFinancialStorage();
  return {
    ownerId: LOCAL_OWNER_ID,
    accounts: [],
    transactions: [],
    savingsGoals: [],
    bills: [],
    creditCards: [],
    cardPurchases: [],
    cardInstallments: [],
    history: [],
    preferences: {
      displayName: 'Usuário',
      hideBalances: true,
      currency: 'BRL',
      defaultPeriod: '6m',
    },
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

export function computeNetWorthSummary(accounts: BankAccount[]) {
  const included = accounts.filter((a) => a.includeInNetWorth);
  const checkingOnlyTotal = included
    .filter((a) => a.type === 'checking')
    .reduce((sum, a) => sum + a.balance, 0);
  const walletTotal = included
    .filter((a) => a.type === 'wallet')
    .reduce((sum, a) => sum + a.balance, 0);
  // Historical snapshots store checking + wallets together; keep this combined total for charts.
  const checkingTotal = checkingOnlyTotal + walletTotal;
  const savingsTotal = included
    .filter((a) => a.type === 'savings')
    .reduce((sum, a) => sum + a.balance, 0);
  const investmentTotal = included
    .filter((a) => a.type === 'investment')
    .reduce((sum, a) => sum + a.balance, 0);

  const institutionKeys = new Set(
    included.map((account) =>
      account.institutionId === 'other' && account.customInstitutionName
        ? `other:${account.customInstitutionName}`
        : account.institutionId
    )
  );

  return {
    totalNetWorth: checkingTotal + savingsTotal + investmentTotal,
    checkingTotal,
    checkingOnlyTotal,
    walletTotal,
    savingsTotal,
    investmentTotal,
    includedCount: included.length,
    totalCount: accounts.length,
    bankCount: institutionKeys.size,
    checkingCount: included.filter((a) => a.type === 'checking').length,
    walletCount: included.filter((a) => a.type === 'wallet').length,
    savingsCount: included.filter((a) => a.type === 'savings').length,
    investmentCount: included.filter((a) => a.type === 'investment').length,
  };
}
