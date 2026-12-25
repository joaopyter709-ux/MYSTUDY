import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { BankAccount, Transaction, TransactionCategory, TransactionType } from '../domain/models.ts';
import { CATEGORIES_BY_TYPE, TRANSACTION_TYPE_LABELS, getInstitutionById } from '../data/institutions.ts';
import { buildTransactionsCsv, downloadTransactionsCsv } from '../utils/csvExport.ts';
import { formatBRL, formatDateBR, formatMonthLabelBR } from '../utils/formatters.ts';
import {
  transactionAmountClass,
  transactionAmountPrefix,
  transactionKindLabel,
} from '../utils/transactionDisplay.ts';
import { CategoryIcon } from './CategoryIcon.tsx';
import { DateFieldBR } from './DateFieldBR.tsx';

interface TransactionsViewProps {
  transactions: Transaction[];
  accounts: BankAccount[];
  hideBalances: boolean;
  onAddTransaction: (defaultType?: TransactionType) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
}

type SortMode = 'newest' | 'oldest' | 'highest' | 'lowest';

export function TransactionsView({
  transactions,
  accounts,
  hideBalances,
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
}: TransactionsViewProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TransactionCategory>('all');
  const [institutionFilter, setInstitutionFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  const accountMap = useMemo(() => {
    const map = new Map<string, BankAccount>();
    for (const acc of accounts) map.set(acc.id, acc);
    return map;
  }, [accounts]);

  const monthOptions = useMemo(() => {
    const keys = Array.from(new Set(transactions.map((tx) => tx.date.slice(0, 7)))).sort().reverse();
    return keys;
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (accountFilter !== 'all' && tx.accountId !== accountFilter) return false;
        if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
        if (institutionFilter !== 'all' && accountMap.get(tx.accountId)?.institutionId !== institutionFilter) return false;
        if (monthFilter !== 'all' && !tx.date.startsWith(monthFilter)) return false;
        if (dateFrom && tx.date < dateFrom) return false;
        if (dateTo && tx.date > dateTo) return false;
        if (!query) return true;
        return (
          tx.description.toLowerCase().includes(query) ||
          tx.category.toLowerCase().includes(query) ||
          (accountMap.get(tx.accountId)?.nickname.toLowerCase().includes(query) ?? false)
        );
      })
      .sort((a, b) => {
        if (sortMode === 'highest') return b.amount - a.amount || b.date.localeCompare(a.date);
        if (sortMode === 'lowest') return a.amount - b.amount || b.date.localeCompare(a.date);
        if (sortMode === 'oldest') {
          return a.date > b.date ? 1 : a.date < b.date ? -1 : a.createdAt.localeCompare(b.createdAt);
        }
        return b.date > a.date ? 1 : b.date < a.date ? -1 : b.createdAt.localeCompare(a.createdAt);
      });
  }, [transactions, typeFilter, accountFilter, categoryFilter, institutionFilter, search, accountMap, monthFilter, dateFrom, dateTo, sortMode]);

  const institutionOptions = useMemo(() => {
    return Array.from(new Set(accounts.map((account) => account.institutionId)));
  }, [accounts]);

  const historyNote = useMemo(() => {
    const dates = transactions.map((tx) => tx.date).sort();
    if (dates.length === 0) return 'Nenhuma movimentação real disponível ainda.';
    return `Histórico disponível de ${formatDateBR(dates[0] ?? '')} a ${formatDateBR(dates[dates.length - 1] ?? '')}. Datas anteriores só aparecem se o banco as enviou.`;
  }, [transactions]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let saving = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense') expense += tx.amount;
      else if (tx.type === 'saving') saving += tx.amount;
    }
    return { income, expense, saving, net: income - expense };
  }, [filteredTransactions]);

  return (
      <div className="space-y-5 animate-fade-slide min-w-0 overflow-x-hidden">
      {/* Period Totals Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-4">
          <p className="text-[12px] text-[#8FA19B]">Entradas</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#16C784] tabular-nums mt-1">
            {formatBRL(totals.income, hideBalances)}
          </p>
        </div>
        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-4">
          <p className="text-[12px] text-[#8FA19B]">Saídas</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#E67C7C] tabular-nums mt-1">
            {formatBRL(totals.expense, hideBalances)}
          </p>
        </div>
        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-4">
          <p className="text-[12px] text-[#8FA19B]">Economias / aportes</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#22B8CF] tabular-nums mt-1">
            {formatBRL(totals.saving, hideBalances)}
          </p>
        </div>
        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-4">
          <p className="text-[12px] text-[#8FA19B]">Saldo líquido</p>
          <p className="text-[20px] sm:text-[22px] font-bold text-[#F2F7F5] tabular-nums mt-1">
            {formatBRL(totals.net, hideBalances)}
          </p>
        </div>
      </div>

      <p className="text-[12.5px] text-[#9AADA6]">{historyNote}</p>

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex max-w-full items-center overflow-x-auto p-1 rounded-xl bg-[#141918] border border-[#202826]">
              {([
                { id: 'all', label: 'Todas' },
                { id: 'income', label: 'Receitas' },
                { id: 'expense', label: 'Despesas' },
                { id: 'saving', label: 'Economias' },
                { id: 'transfer', label: 'Transferências' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTypeFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    typeFilter === opt.id
                      ? 'bg-[#202927] text-[#F2F7F5]'
                      : 'text-[#82948E] hover:text-[#E2EDE9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              aria-label="Filtrar por conta bancária"
              className="bg-[#141918] border border-[#202826] rounded-xl px-3 py-2 text-[12.5px] font-medium text-[#CFE0DA] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50 cursor-pointer"
            >
              <option value="all">Todas as contas</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.nickname}
                </option>
              ))}
            </select>

            <select
              value={institutionFilter}
              onChange={(e) => setInstitutionFilter(e.target.value)}
              aria-label="Filtrar por instituição"
              className="bg-[#141918] border border-[#202826] rounded-xl px-3 py-2 text-[12.5px] font-medium text-[#CFE0DA] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50 cursor-pointer"
            >
              <option value="all">Todas as instituições</option>
              {institutionOptions.map((institutionId) => (
                <option key={institutionId} value={institutionId}>
                  {getInstitutionById(institutionId).shortName}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | TransactionCategory)}
              aria-label="Filtrar por categoria"
              className="bg-[#141918] border border-[#202826] rounded-xl px-3 py-2 text-[12.5px] font-medium text-[#CFE0DA] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50 cursor-pointer"
            >
              <option value="all">Todas as categorias</option>
              {Array.from(new Set(Object.values(CATEGORIES_BY_TYPE).flat())).map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>

            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              aria-label="Filtrar por mês"
              className="bg-[#141918] border border-[#202826] rounded-xl px-3 py-2 text-[12.5px] font-medium text-[#CFE0DA] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50 cursor-pointer"
            >
              <option value="all">Todos os meses</option>
              {monthOptions.map((monthKey) => (
                <option key={monthKey} value={monthKey}>
                  {formatMonthLabelBR(monthKey)}
                </option>
              ))}
            </select>

          </div>

          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="relative flex-1 min-w-[180px] lg:w-[280px]">
              <Search className="w-4 h-4 text-[#6D807A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar descrição, conta, categoria"
                aria-label="Buscar movimentações"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#141918] border border-[#202826] text-[13px] text-[#F2F7F5] placeholder:text-[#7A8C86] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                downloadTransactionsCsv(
                  `mybalance-extrato-${dateFrom || 'inicio'}-${dateTo || 'fim'}.csv`,
                  buildTransactionsCsv(filteredTransactions, accounts)
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#234337] text-[#16C784] text-[12.5px] font-medium whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Exportar CSV
            </button>

            <button
              type="button"
              onClick={() => onAddTransaction(typeFilter === 'all' ? 'expense' : typeFilter)}
              aria-label="Registrar movimentação"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Registrar</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-3xl">
          <div>
            <label htmlFor="tx-date-from" className="block text-[12px] text-[#9AADA6] mb-1">
              De
            </label>
            <DateFieldBR id="tx-date-from" value={dateFrom} onChange={setDateFrom} />
          </div>
          <div>
            <label htmlFor="tx-date-to" className="block text-[12px] text-[#9AADA6] mb-1">
              Até
            </label>
            <DateFieldBR id="tx-date-to" value={dateTo} onChange={setDateTo} />
          </div>
          <div>
            <label htmlFor="tx-sort" className="block text-[12px] text-[#9AADA6] mb-1">
              Ordenar
            </label>
            <select
              id="tx-sort"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Ordenar movimentações"
              className="w-full bg-[#141918] border border-[#202826] rounded-xl px-3 py-2.5 text-[12.5px] font-medium text-[#CFE0DA] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50 cursor-pointer"
            >
              <option value="newest">Mais recentes</option>
              <option value="oldest">Mais antigas</option>
              <option value="highest">Maior valor</option>
              <option value="lowest">Menor valor</option>
            </select>
          </div>
        </div>
      </div>

      {/* Ledger Card */}
      <section className="bg-[#141918] border border-[#202826] rounded-2xl overflow-hidden">
        {filteredTransactions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-[15px] font-medium text-[#D8E5E0]">Nenhuma movimentação encontrada.</p>
            <p className="text-[13px] text-[#7B8E88] mt-1">
              Ajuste os filtros ou registre uma nova entrada, despesa ou economia.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#1E2624]">
            {filteredTransactions.map((tx) => {
              const acc = accountMap.get(tx.accountId);

              return (
                <div
                  key={tx.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#18201E] transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <CategoryIcon category={tx.category} type={tx.type} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="text-[14px] font-medium text-[#F2F7F5] truncate">
                          {tx.description}
                        </p>
                        {tx.type === 'saving' && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#10282E] border border-[#1F5560] text-[10.5px] font-semibold text-[#5ED4E6] shrink-0">
                            Aporte
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#7B8E88] truncate mt-0.5">
                        {tx.type === 'saving' ? transactionKindLabel(tx.type) : TRANSACTION_TYPE_LABELS[tx.type]}
                        <span aria-hidden="true"> · </span>
                        {tx.category}
                        <span aria-hidden="true"> · </span>
                        {acc?.nickname ?? 'Conta removida'}
                        <span aria-hidden="true"> · </span>
                        {formatDateBR(tx.date)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <span className={`text-[14px] font-semibold tabular-nums ${transactionAmountClass(tx.type)}`}>
                      {transactionAmountPrefix(tx.type)}
                      {formatBRL(tx.amount, hideBalances)}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        aria-label={`Editar ${tx.description}`}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#26322E] text-[#C5D5CF] hover:text-[#F2F7F5] hover:bg-[#222C29] transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline text-[12px] font-medium">Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(tx.id)}
                        aria-label={`Excluir ${tx.description}`}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#442929] text-[#E67C7C] hover:bg-[#261A1A] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline text-[12px] font-medium">Excluir</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
