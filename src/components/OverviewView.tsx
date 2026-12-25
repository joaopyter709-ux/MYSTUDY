import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import type {
  AccountType,
  BankAccount,
  CardInstallment,
  CardPurchase,
  CreditCard,
  HistoricalSnapshot,
  NavigationTab,
  PayableBill,
  PeriodFilter,
  Transaction,
  TransactionType,
} from '../domain/models.ts';
import { CreditCardsPanel } from './CreditCardsPanel.tsx';
import { InsightsPanel } from './InsightsPanel.tsx';
import { DateFieldBR } from './DateFieldBR.tsx';
import { buildCashflowSummary, type CashflowPeriod } from '../utils/periodAnalytics.ts';
import { getInstitutionById } from '../data/institutions.ts';
import { computeNetWorthSummary } from '../data/mockRepository.ts';
import { buildDonutSlices } from '../utils/donut.ts';
import { computeWealthSummary } from '../utils/wealth.ts';
import {
  formatBRL,
  formatCompactBRL,
  formatPercent,
  formatRelativeDate,
} from '../utils/formatters.ts';
import {
  transactionAmountClass,
  transactionAmountPrefix,
  transactionKindLabel,
} from '../utils/transactionDisplay.ts';
import { CategoryIcon } from './CategoryIcon.tsx';

interface OverviewViewProps {
  accounts: BankAccount[];
  transactions: Transaction[];
  bills: PayableBill[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
  history: HistoricalSnapshot[];
  period: PeriodFilter;
  hideBalances: boolean;
  connectedCount?: number;
  isSyncingBalances?: boolean;
  lastSyncedAt?: string | null;
  onSyncConnectedBalances?: () => void;
  onPeriodChange: (period: PeriodFilter) => void;
  onNavigate: (tab: NavigationTab, accountFilter?: AccountType | 'all') => void;
  onOpenNewTransaction: (defaultType?: TransactionType) => void;
  onOpenEditTransaction: (tx: Transaction) => void;
  onQuickUpdateBalance: (account: BankAccount) => void;
  onAddCard: () => void;
  onAddCardPurchase: () => void;
  onEditCard: (card: CreditCard) => void;
}

const DONUT_PALETTE = [
  '#16C784',
  '#10A37F',
  '#22B8CF',
  '#0E8A63',
  '#2DD4BF',
  '#156D53',
  '#3B9C9C',
  '#24584C',
];

function Sparkline({ data, color, id }: { data: number[]; color: string; id: string }) {
  const chartData = data.map((value, idx) => ({ idx, value }));
  return (
    <div className="w-[96px] sm:w-[110px] h-[44px] shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 4, right: 2, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fill={`url(#spark-${id})`}
            dot={false}
            isAnimationActive={true}
            animationDuration={450}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function accountCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'conta' : 'contas'}`;
}

export function OverviewView({
  accounts,
  transactions,
  bills,
  creditCards,
  cardPurchases,
  cardInstallments,
  history,
  period,
  hideBalances,
  connectedCount = 0,
  isSyncingBalances = false,
  lastSyncedAt = null,
  onSyncConnectedBalances,
  onPeriodChange,
  onNavigate,
  onOpenNewTransaction,
  onOpenEditTransaction,
  onQuickUpdateBalance,
  onAddCard,
  onAddCardPurchase,
  onEditCard,
}: OverviewViewProps) {
  const [chartMode, setChartMode] = useState<'cashflow' | 'networth'>('cashflow');
  const [cashflowPeriod, setCashflowPeriod] = useState<CashflowPeriod>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [donutMode, setDonutMode] = useState<'categories' | 'banks'>('categories');
  const [txFilter, setTxFilter] = useState<'all' | TransactionType>('all');

  const summary = useMemo(() => computeNetWorthSummary(accounts), [accounts]);
  const wealth = useMemo(
    () => computeWealthSummary(accounts, bills, creditCards, cardPurchases, cardInstallments),
    [accounts, bills, creditCards, cardPurchases, cardInstallments]
  );

  const filteredHistory = useMemo(() => {
    const base = history.map((item, idx) => {
      if (idx === history.length - 1) {
        return {
          ...item,
          totalNetWorth: summary.totalNetWorth,
          checkingTotal: summary.checkingTotal,
          savingsTotal: summary.savingsTotal,
          investmentTotal: summary.investmentTotal,
        };
      }
      return item;
    });
    if (period === '6m') return base.slice(-6);
    if (period === '12m') return base.slice(-12);
    return base;
  }, [history, period, summary]);

  const currentMonth = filteredHistory[filteredHistory.length - 1];
  const previousMonth = filteredHistory[filteredHistory.length - 2];
  const netWorthDelta =
    currentMonth && previousMonth ? currentMonth.totalNetWorth - previousMonth.totalNetWorth : 0;
  const netWorthDeltaPct =
    previousMonth && previousMonth.totalNetWorth > 0
      ? (netWorthDelta / previousMonth.totalNetWorth) * 100
      : 0;

  const cashflow = useMemo(
    () => buildCashflowSummary(transactions, cashflowPeriod, undefined, customFrom, customTo),
    [transactions, cashflowPeriod, customFrom, customTo]
  );
  const periodIncome = cashflow.totalIncome;
  const periodExpense = cashflow.totalExpense;
  const periodNet = cashflow.net;

  const accountMap = useMemo(() => {
    const map = new Map<string, BankAccount>();
    for (const acc of accounts) map.set(acc.id, acc);
    return map;
  }, [accounts]);

  const donutData = useMemo(() => {
    if (donutMode === 'banks') {
      const grouped = new Map<string, number>();
      for (const acc of accounts) {
        if (!acc.includeInNetWorth || acc.balance <= 0) continue;
        const inst = getInstitutionById(acc.institutionId);
        const name = acc.institutionId === 'other' && acc.customInstitutionName
          ? acc.customInstitutionName
          : inst.shortName;
        grouped.set(name, (grouped.get(name) ?? 0) + acc.balance);
      }
      return buildDonutSlices(Array.from(grouped.entries()), DONUT_PALETTE, { maxVisible: 8 });
    }

    const grouped = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      grouped.set(tx.category, (grouped.get(tx.category) ?? 0) + tx.amount);
    }
    for (const purchase of cardPurchases) {
      grouped.set(purchase.category, (grouped.get(purchase.category) ?? 0) + purchase.amount);
    }
    return buildDonutSlices(Array.from(grouped.entries()), DONUT_PALETTE, { maxVisible: 6 });
  }, [accounts, transactions, cardPurchases, donutMode]);

  const donutTotal = useMemo(
    () => donutData.reduce((sum, item) => sum + item.value, 0),
    [donutData]
  );

  const recentTransactions = useMemo(() => {
    const purchaseTx: Transaction[] = cardPurchases.map((purchase) => ({
      id: purchase.id,
      ownerId: purchase.ownerId,
      accountId: purchase.cardId,
      type: 'expense',
      category: purchase.category,
      description: `${purchase.description}${purchase.installments > 1 ? ` · ${purchase.installments}x` : ''} · cartão`,
      amount: purchase.amount,
      date: purchase.date,
      createdAt: purchase.createdAt,
      source: 'manual',
    }));
    return [...transactions, ...purchaseTx]
      .filter((tx) => (txFilter === 'all' ? true : tx.type === txFilter))
      .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : b.createdAt.localeCompare(a.createdAt)))
      .slice(0, 7);
  }, [transactions, cardPurchases, txFilter]);

  const checkingSpark = useMemo(() => filteredHistory.map((h) => h.checkingTotal), [filteredHistory]);
  const savingsSpark = useMemo(() => filteredHistory.map((h) => h.savingsTotal), [filteredHistory]);
  const investSpark = useMemo(() => filteredHistory.map((h) => h.investmentTotal), [filteredHistory]);
  const primaryChecking = accounts.find((a) => a.type === 'checking' || a.type === 'wallet');
  const chartCopy =
    chartMode === 'cashflow'
      ? {
          title: 'Receitas vs. Despesas',
          subtitle: 'Fluxo de caixa do período selecionado',
        }
      : {
          title: 'Patrimônio líquido ajustado',
          subtitle: 'Patrimônio positivo menos compromissos pendentes',
        };

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Compact Workspace Action Bar matching reference rhythm */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-[#141918] border border-[#202826]">
          <button
            type="button"
            onClick={() => setChartMode('cashflow')}
            className={`px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
              chartMode === 'cashflow'
                ? 'bg-[#16C784] text-[#071510] shadow-sm'
                : 'text-[#92A49E] hover:text-[#F2F7F5]'
            }`}
          >
            Receitas vs. Despesas
          </button>
          <button
            type="button"
            onClick={() => setChartMode('networth')}
            className={`px-3.5 py-2 rounded-lg text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
              chartMode === 'networth'
                ? 'bg-[#16C784] text-[#071510] shadow-sm'
                : 'text-[#92A49E] hover:text-[#F2F7F5]'
            }`}
          >
            Patrimônio
          </button>
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-2.5">
          {chartMode === 'cashflow' ? (
            <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-[#141918] border border-[#202826]">
              {([
                { id: 'day', label: 'Diário' },
                { id: 'week', label: 'Semanal' },
                { id: 'month', label: 'Mensal' },
                { id: 'year', label: 'Anual' },
                { id: 'custom', label: 'Personalizado' },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCashflowPeriod(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    cashflowPeriod === item.id ? 'bg-[#202927] text-[#F2F7F5]' : 'text-[#82948E] hover:text-[#F2F7F5]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center p-1 rounded-xl bg-[#141918] border border-[#202826]">
              {([
                { id: '6m', label: '6 meses' },
                { id: '12m', label: '12 meses' },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onPeriodChange(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    period === item.id || (period === 'year' && item.id === '12m')
                      ? 'bg-[#202927] text-[#F2F7F5]'
                      : 'text-[#82948E] hover:text-[#F2F7F5]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenNewTransaction('expense')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16C784] hover:bg-[#19D88F] active:scale-[0.98] text-[#071510] text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span className="hidden sm:inline">Nova movimentação</span>
            <span className="sm:hidden">Lançar</span>
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <button type="button" onClick={() => onNavigate('wealth')} className="balance-card-gradient rounded-2xl p-4 text-left cursor-pointer">
          <p className="text-[12px] text-[#9AADA6]">Patrimônio positivo</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#F2F7F5] tabular-nums mt-1">{formatBRL(wealth.positiveWealth, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Dinheiro real em contas, Pix e carteiras</p>
        </button>
        <button type="button" onClick={() => onNavigate('wealth')} className="bg-[#141918] border border-[#202826] rounded-2xl p-4 text-left hover:border-[#2C3A36] cursor-pointer">
          <p className="text-[12px] text-[#9AADA6]">Patrimônio líquido ajustado</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#16C784] tabular-nums mt-1">{formatBRL(wealth.adjustedNetWorth, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Positivo menos dívidas e compromissos</p>
        </button>
        <button type="button" onClick={() => onNavigate('wealth')} className="bg-[#141918] border border-[#202826] rounded-2xl p-4 text-left hover:border-[#2C3A36] cursor-pointer">
          <p className="text-[12px] text-[#9AADA6]">Dinheiro disponível para gastar</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#22B8CF] tabular-nums mt-1">{formatBRL(wealth.freeToSpend, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Caixa livre depois do dinheiro comprometido</p>
        </button>
        <button type="button" onClick={() => onNavigate('wealth')} className="bg-[#141918] border border-[#202826] rounded-2xl p-4 text-left hover:border-[#2C3A36] cursor-pointer">
          <p className="text-[12px] text-[#9AADA6]">Dinheiro comprometido</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#F5C451] tabular-nums mt-1">{formatBRL(wealth.committedCash, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Faturas, contas e obrigações próximas</p>
        </button>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#141918] border border-[#202826] p-4">
          <p className="text-[12px] text-[#9AADA6]">Reservas e investimentos</p>
          <p className="text-[18px] font-semibold text-[#F2F7F5] tabular-nums mt-1">{formatBRL(wealth.reservedAssets, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Poupança e investimentos, separados do caixa imediato</p>
        </div>
        <div className="rounded-2xl bg-[#141918] border border-[#202826] p-4">
          <p className="text-[12px] text-[#9AADA6]">Gastos no cartão</p>
          <p className="text-[18px] font-semibold text-[#E67C7C] tabular-nums mt-1">{formatBRL(wealth.snapshot.cardSpendingTotal, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Compras no cartão, fora do patrimônio positivo</p>
        </div>
        <div className="rounded-2xl bg-[#141918] border border-[#202826] p-4">
          <p className="text-[12px] text-[#9AADA6]">Limite disponível do cartão</p>
          <p className="text-[18px] font-semibold text-[#22B8CF] tabular-nums mt-1">{formatBRL(wealth.cardAvailableLimit, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Não entra no dinheiro livre para gastar</p>
        </div>
        <div className="rounded-2xl bg-[#141918] border border-[#202826] p-4">
          <p className="text-[12px] text-[#9AADA6]">Faturas pendentes</p>
          <p className="text-[18px] font-semibold text-[#E67C7C] tabular-nums mt-1">{formatBRL(wealth.snapshot.currentCardStatements, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Valor a pagar nas faturas atuais</p>
        </div>
        <div className="rounded-2xl bg-[#141918] border border-[#202826] p-4">
          <p className="text-[12px] text-[#9AADA6]">Parcelas futuras</p>
          <p className="text-[18px] font-semibold text-[#F2F7F5] tabular-nums mt-1">{formatBRL(wealth.snapshot.futureCardInstallments, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Compromissos de cartão depois da fatura atual</p>
        </div>
        <div className="rounded-2xl bg-[#141918] border border-[#202826] p-4">
          <p className="text-[12px] text-[#9AADA6]">Dívidas e faturas pendentes</p>
          <p className="text-[18px] font-semibold text-[#E67C7C] tabular-nums mt-1">{formatBRL(wealth.snapshot.pendingCommitments, hideBalances)}</p>
          <p className="text-[11.5px] text-[#9AADA6] mt-1">Saldo total de dívidas, inclusive parcelas futuras</p>
        </div>
      </section>

      <InsightsPanel
        transactions={transactions}
        hideBalances={hideBalances}
        period={cashflowPeriod}
        customFrom={customFrom}
        customTo={customTo}
      />

      <CreditCardsPanel
        cards={creditCards}
        summaries={wealth.snapshot.cards}
        hideBalances={hideBalances}
        cardLimitTotal={wealth.snapshot.cardLimitTotal}
        cardAvailableLimit={wealth.snapshot.cardAvailableLimit}
        cardSpendingTotal={wealth.snapshot.cardSpendingTotal}
        currentCardStatements={wealth.snapshot.currentCardStatements}
        futureCardInstallments={wealth.snapshot.futureCardInstallments}
        unpaidInstallmentPurchases={wealth.snapshot.unpaidInstallmentPurchases}
        bills={bills}
        onAddCard={onAddCard}
        onAddPurchase={onAddCardPurchase}
        onEditCard={onEditCard}
      />

      {/* Primary Hero Row: Main Area Chart + Account Balances Stack */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Primary Chart Card */}
        <section className="xl:col-span-8 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
            <div>
              <p className="text-[13px] font-semibold text-[#F2F7F5]">{chartCopy.title}</p>
              <p className="text-[12.5px] text-[#8FA19B] mt-0.5 mb-2">
                {chartCopy.subtitle}
                {connectedCount > 0 && (
                  <span className="text-[#16C784]">
                    {' · '}
                    {isSyncingBalances
                      ? 'Atualizando saldos...'
                      : lastSyncedAt
                        ? `Sincronizado ${formatRelativeDate(lastSyncedAt)}`
                        : `${connectedCount} conexão(ões) ativa(s)`}
                  </span>
                )}
              </p>
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#F2F7F5] tabular-nums leading-none">
                  {chartMode === 'cashflow'
                    ? formatBRL(periodNet, hideBalances)
                    : formatBRL(wealth.adjustedNetWorth, hideBalances)}
                </h2>
                {chartMode === 'cashflow' ? (
                  <span className="text-[12.5px] text-[#B4C5BF] font-medium tabular-nums">
                    Total recebido {formatBRL(periodIncome, hideBalances)}
                    <span aria-hidden="true"> · </span>
                    Total gasto {formatBRL(periodExpense, hideBalances)}
                    <span aria-hidden="true"> · </span>
                    Saldo líquido {formatBRL(periodNet, hideBalances)}
                  </span>
                ) : (
                  <span className="text-[12.5px] text-[#16C784] font-medium tabular-nums">
                    {netWorthDelta >= 0 ? '+' : ''}
                    {formatBRL(netWorthDelta, hideBalances)} ({formatPercent(netWorthDeltaPct)}) no mês
                  </span>
                )}
              </div>
            </div>

            {connectedCount > 0 && onSyncConnectedBalances ? (
              <button
                type="button"
                disabled={isSyncingBalances}
                onClick={onSyncConnectedBalances}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#234337] bg-[#172822] hover:bg-[#1E362D] text-[12.5px] font-medium text-[#16C784] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#16C784] ${isSyncingBalances ? 'animate-spin' : ''}`}
                />
                {isSyncingBalances ? 'Atualizando...' : 'Atualizar saldos'}
              </button>
            ) : (
              primaryChecking && (
                <button
                  type="button"
                  onClick={() => onQuickUpdateBalance(primaryChecking)}
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#26322E] bg-[#18201E] hover:border-[#344A43] text-[12.5px] font-medium text-[#C8D8D2] transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#16C784]" />
                  Atualizar saldo
                </button>
              )
            )}
          </div>

          {chartMode === 'cashflow' && cashflowPeriod === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4 max-w-xl">
              <DateFieldBR id="cashflow-from" value={customFrom} onChange={setCustomFrom} />
              <DateFieldBR id="cashflow-to" value={customTo} onChange={setCustomTo} />
            </div>
          )}

          {chartMode === 'cashflow' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4">
              <p className="text-[12px] text-[#9AADA6]">
                Semana vs. anterior: despesas {formatBRL(cashflow.weekOverWeek.expenseDelta, hideBalances)} ({formatPercent(cashflow.weekOverWeek.expenseDeltaPct)})
              </p>
              <p className="text-[12px] text-[#9AADA6]">
                Mês vs. anterior: despesas {formatBRL(cashflow.monthOverMonth.expenseDelta, hideBalances)} ({formatPercent(cashflow.monthOverMonth.expenseDeltaPct)})
              </p>
            </div>
          )}

          <div className="w-full h-[250px] sm:h-[285px] min-h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'cashflow' ? (
                <AreaChart data={cashflow.series} margin={{ top: 10, right: 8, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#16C784" stopOpacity={0.42} />
                      <stop offset="100%" stopColor="#16C784" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22B8CF" stopOpacity={0.34} />
                      <stop offset="100%" stopColor="#22B8CF" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1F2825" strokeDasharray="0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#9AADA6', fontSize: 12 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#9AADA6', fontSize: 12 }}
                    tickFormatter={(v) => (hideBalances ? '•••' : formatCompactBRL(Number(v)))}
                    width={78}
                  />
                  <Tooltip
                    cursor={{ stroke: '#2F3F39', strokeWidth: 1 }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="rounded-xl bg-[#0F1413] border border-[#273530] px-3.5 py-2.5 shadow-xl text-[12.5px]">
                          <p className="font-semibold text-[#F2F7F5] mb-1.5">{label}</p>
                          {payload.map((entry) => (
                            <div
                              key={String(entry.dataKey)}
                              className="flex items-center justify-between gap-4 py-0.5 tabular-nums"
                            >
                              <span className="flex items-center gap-2 text-[#A7B9B3]">
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: String(entry.color) }}
                                />
                                {entry.dataKey === 'income' ? 'Receitas' : 'Despesas'}
                              </span>
                              <span className="font-medium text-[#F2F7F5]">
                                {formatBRL(Number(entry.value ?? 0), hideBalances)}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="income"
                    stroke="#16C784"
                    strokeWidth={2.2}
                    fill="url(#incomeGrad)"
                    activeDot={{ r: 4, fill: '#16C784', stroke: '#0A0D0C', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="expense"
                    stroke="#22B8CF"
                    strokeWidth={2.2}
                    fill="url(#expenseGrad)"
                    activeDot={{ r: 4, fill: '#22B8CF', stroke: '#0A0D0C', strokeWidth: 2 }}
                  />
                </AreaChart>
              ) : (
                <AreaChart data={filteredHistory} margin={{ top: 10, right: 8, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="netWorthGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#16C784" stopOpacity={0.48} />
                      <stop offset="100%" stopColor="#16C784" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1F2825" strokeDasharray="0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#9AADA6', fontSize: 12 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#9AADA6', fontSize: 12 }}
                    tickFormatter={(v) => (hideBalances ? '•••' : formatCompactBRL(Number(v)))}
                    width={78}
                  />
                  <Tooltip
                    cursor={{ stroke: '#2F3F39', strokeWidth: 1 }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const value = Number(payload[0]?.value ?? 0);
                      return (
                        <div className="rounded-xl bg-[#0F1413] border border-[#273530] px-3.5 py-2.5 shadow-xl text-[12.5px]">
                          <p className="font-semibold text-[#F2F7F5] mb-1">{label} de 2026</p>
                          <p className="text-[#16C784] font-medium tabular-nums">
                            {formatBRL(value, hideBalances)}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="totalNetWorth"
                    stroke="#16C784"
                    strokeWidth={2.4}
                    fill="url(#netWorthGrad)"
                    activeDot={{ r: 4, fill: '#16C784', stroke: '#0A0D0C', strokeWidth: 2 }}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-center gap-6 pt-3 text-[12.5px] text-[#B5C6C0]">
            {chartMode === 'cashflow' ? (
              <>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#16C784]" aria-hidden="true" />
                  Receitas
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#22B8CF]" aria-hidden="true" />
                  Despesas
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16C784]" aria-hidden="true" />
                Evolução dos ativos ({summary.bankCount}{' '}
                {summary.bankCount === 1 ? 'banco' : 'bancos'} · {accountCountLabel(summary.includedCount)})
              </span>
            )}
          </div>
        </section>

        {/* Right: Signature Emerald Gradient Account Balance Cards */}
        <section className="xl:col-span-4 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[16px] font-semibold text-[#F2F7F5]">Saldos das Contas</h2>
              <p className="text-[12px] text-[#9AADA6] mt-0.5">
                {summary.bankCount} {summary.bankCount === 1 ? 'banco' : 'bancos'} ·{' '}
                {accountCountLabel(summary.includedCount)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('accounts', 'all')}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#8FA19B] hover:text-[#16C784] transition-colors whitespace-nowrap"
            >
              Ver todas
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-col gap-3 flex-1 justify-between">
            <button
              type="button"
              onClick={() => onNavigate('accounts', 'checking')}
              className="balance-card-gradient rounded-xl p-4 flex items-center justify-between gap-3 text-left transition-colors duration-150 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16C784]/60"
            >
              <div className="min-w-0">
                <p className="text-[13px] text-[#A2B6AF] group-hover:text-[#D8E7E1] transition-colors truncate">
                  Conta Corrente
                </p>
                <p className="text-[12px] text-[#9AADA6] mt-0.5">{accountCountLabel(summary.checkingCount)}</p>
                <p className="text-[22px] sm:text-[23px] font-bold text-[#F2F7F5] tabular-nums tracking-tight mt-1">
                  {formatBRL(summary.checkingOnlyTotal, hideBalances)}
                </p>
              </div>
              <Sparkline id="checking" data={checkingSpark} color="#16C784" />
            </button>

            {summary.walletCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('accounts', 'wallet')}
                className="balance-card-gradient rounded-xl p-4 flex items-center justify-between gap-3 text-left transition-colors duration-150 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16C784]/60"
              >
                <div className="min-w-0">
                  <p className="text-[13px] text-[#A2B6AF] group-hover:text-[#D8E7E1] transition-colors truncate">
                    Carteira Digital
                  </p>
                  <p className="text-[12px] text-[#9AADA6] mt-0.5">{accountCountLabel(summary.walletCount)}</p>
                  <p className="text-[22px] sm:text-[23px] font-bold text-[#F2F7F5] tabular-nums tracking-tight mt-1">
                    {formatBRL(summary.walletTotal, hideBalances)}
                  </p>
              </div>
            </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('accounts', 'savings')}
              className="balance-card-gradient rounded-xl p-4 flex items-center justify-between gap-3 text-left transition-colors duration-150 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16C784]/60"
            >
              <div className="min-w-0">
                <p className="text-[13px] text-[#A2B6AF] group-hover:text-[#D8E7E1] transition-colors truncate">
                  Poupança
                </p>
                <p className="text-[12px] text-[#9AADA6] mt-0.5">{accountCountLabel(summary.savingsCount)}</p>
                <p className="text-[22px] sm:text-[23px] font-bold text-[#F2F7F5] tabular-nums tracking-tight mt-1">
                  {formatBRL(summary.savingsTotal, hideBalances)}
                </p>
              </div>
              <Sparkline id="savings" data={savingsSpark} color="#22B8CF" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('accounts', 'investment')}
              className="balance-card-gradient rounded-xl p-4 flex items-center justify-between gap-3 text-left transition-colors duration-150 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16C784]/60"
            >
              <div className="min-w-0">
                <p className="text-[13px] text-[#A2B6AF] group-hover:text-[#D8E7E1] transition-colors truncate">
                  Investimentos
                </p>
                <p className="text-[12px] text-[#9AADA6] mt-0.5">{accountCountLabel(summary.investmentCount)}</p>
                <p className="text-[22px] sm:text-[23px] font-bold text-[#F2F7F5] tabular-nums tracking-tight mt-1">
                  {formatBRL(summary.investmentTotal, hideBalances)}
                </p>
              </div>
              <Sparkline id="invest" data={investSpark} color="#16C784" />
            </button>
          </div>
        </section>
      </div>

      {/* Secondary Row: Segmented Donut + Recent Transactions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Donut Card */}
        <section className="xl:col-span-5 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-[16px] font-semibold text-[#F2F7F5]">
                {donutMode === 'categories' ? 'Categorias de Gastos' : 'Distribuição por Banco'}
              </h2>
              {donutMode === 'banks' && (
                <p className="text-[12px] text-[#9AADA6] mt-0.5">
                  {summary.bankCount} {summary.bankCount === 1 ? 'banco' : 'bancos'} ·{' '}
                  {accountCountLabel(summary.includedCount)} incluídas
                </p>
              )}
            </div>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#101413] border border-[#202826]">
              <button
                type="button"
                onClick={() => setDonutMode('categories')}
                className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                  donutMode === 'categories'
                    ? 'bg-[#202927] text-[#F2F7F5]'
                    : 'text-[#7B8E88] hover:text-[#CFE0DA]'
                }`}
              >
                Gastos
              </button>
              <button
                type="button"
                onClick={() => setDonutMode('banks')}
                className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                  donutMode === 'banks'
                    ? 'bg-[#202927] text-[#F2F7F5]'
                    : 'text-[#7B8E88] hover:text-[#CFE0DA]'
                }`}
              >
                Bancos
              </button>
            </div>
          </div>

          {donutData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <p className="text-[14px] text-[#8FA19B]">Ainda não há dados para exibir.</p>
              <button
                type="button"
                onClick={() => onOpenNewTransaction('expense')}
                className="mt-3 text-[13px] font-medium text-[#16C784] hover:underline"
              >
                Registrar primeira despesa
              </button>
            </div>
          ) : (
            <div className="flex flex-col flex-1 justify-between">
              <div className="relative w-full h-[215px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={92}
                      paddingAngle={1.5}
                      stroke="#141918"
                      strokeWidth={2}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const item = payload[0]?.payload as { name: string; value: number; percent: number };
                        return (
                          <div className="rounded-xl bg-[#0F1413] border border-[#273530] px-3 py-2 text-[12.5px] shadow-xl">
                            <p className="font-semibold text-[#F2F7F5]">{item.name}</p>
                            <p className="text-[#16C784] tabular-nums">
                              {formatBRL(item.value, hideBalances)} · {formatPercent(item.percent)}
                            </p>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="text-center px-3">
                    <p className="text-[11px] text-[#9AADA6]">
                      {donutMode === 'categories' ? 'Total gasto' : 'Patrimônio'}
                    </p>
                    <p className="text-[14px] font-semibold text-[#F2F7F5] tabular-nums mt-0.5">
                      {formatBRL(donutTotal, hideBalances)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2.5">
                {donutData.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-3 text-[13.5px] py-0.5"
                  >
                    <span className="flex items-center gap-2.5 text-[#C5D5CF] truncate pr-3">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="text-[#F2F7F5] font-medium tabular-nums shrink-0 text-right">
                      {formatBRL(item.value, hideBalances)}
                      <span className="text-[#9AADA6] font-normal"> · {formatPercent(item.percent, 2)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right: Recent Transactions List */}
        <section className="xl:col-span-7 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-[16px] font-semibold text-[#F2F7F5]">Histórico de movimentações</h2>
            <div className="flex items-center gap-2">
              <select
                value={txFilter}
                onChange={(e) => setTxFilter(e.target.value as 'all' | TransactionType)}
                aria-label="Filtrar movimentações recentes"
                className="bg-[#18201E] border border-[#26322E] rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-[#CFE0DA] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50 cursor-pointer"
              >
                <option value="all">Todas</option>
                <option value="income">Receitas</option>
                <option value="expense">Despesas</option>
                <option value="saving">Economias</option>
              </select>
            </div>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <p className="text-[14px] text-[#8FA19B]">Nenhuma movimentação encontrada para este filtro.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#1E2624] flex-1">
              {recentTransactions.map((tx) => {
                const account = accountMap.get(tx.accountId);
                const card = creditCards.find((item) => item.id === tx.accountId);
                const bankName = account ? account.nickname : card ? card.nickname : 'Conta removida';

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => {
                      if (transactions.some((item) => item.id === tx.id)) onOpenEditTransaction(tx);
                    }}
                    className="w-full py-3 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-[#19211F] transition-colors duration-150 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <CategoryIcon category={tx.category} type={tx.type} />
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-[#EEF5F2] truncate">
                          {tx.description}
                        </p>
                        <p className="text-[12px] text-[#7B8E88] truncate mt-0.5">
                          {formatRelativeDate(tx.date)}
                          <span aria-hidden="true"> · </span>
                          {bankName}
                          <span aria-hidden="true"> · </span>
                          {tx.category}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {tx.type === 'saving' && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#10282E] border border-[#1F5560] text-[10.5px] font-semibold text-[#5ED4E6]">
                          Aporte
                        </span>
                      )}
                      <span className={`text-[14px] font-semibold tabular-nums ${transactionAmountClass(tx.type)}`}>
                        {transactionAmountPrefix(tx.type)}
                        {formatBRL(tx.amount, hideBalances)}
                      </span>
                      <span className="sr-only">{transactionKindLabel(tx.type)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-3 mt-2 border-t border-[#1E2624] flex items-center justify-between">
            <span className="text-[12px] text-[#6F827C]">
              Exibindo {recentTransactions.length} de {transactions.length} registros
            </span>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#16C784] hover:text-[#2BE09B] transition-colors whitespace-nowrap"
            >
              Ver extrato completo
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
