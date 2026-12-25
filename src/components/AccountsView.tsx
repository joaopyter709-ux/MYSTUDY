import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AccountType, BankAccount } from '../domain/models.ts';
import { ACCOUNT_TYPE_LABELS, getInstitutionById } from '../data/institutions.ts';
import { computeNetWorthSummary } from '../data/mockRepository.ts';
import { formatBRL, formatPercent, formatRelativeDate } from '../utils/formatters.ts';
import { BankBadge } from './BankBadge.tsx';

interface AccountsViewProps {
  accounts: BankAccount[];
  initialFilter: AccountType | 'all';
  hideBalances: boolean;
  connectedCount?: number;
  isSyncingBalances?: boolean;
  lastSyncedAt?: string | null;
  onSyncConnectedBalances?: () => void;
  onAddAccount: () => void;
  onEditAccount: (account: BankAccount) => void;
  onUpdateBalance: (account: BankAccount) => void;
  onToggleInclude: (accountId: string) => void;
  onDeleteAccount: (accountId: string) => void;
}

const FILTER_OPTIONS: Array<{ id: AccountType | 'all'; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'checking', label: 'Corrente' },
  { id: 'savings', label: 'Poupança' },
  { id: 'investment', label: 'Investimentos' },
  { id: 'wallet', label: 'Carteira' },
];

export function AccountsView({
  accounts,
  initialFilter,
  hideBalances,
  connectedCount = 0,
  isSyncingBalances = false,
  lastSyncedAt = null,
  onSyncConnectedBalances,
  onAddAccount,
  onEditAccount,
  onUpdateBalance,
  onToggleInclude,
  onDeleteAccount,
}: AccountsViewProps) {
  const [filter, setFilter] = useState<AccountType | 'all'>(initialFilter);
  const [search, setSearch] = useState('');

  const summary = useMemo(() => computeNetWorthSummary(accounts), [accounts]);

  const filteredAccounts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (filter !== 'all' && acc.type !== filter) return false;
      if (!query) return true;
      const inst = getInstitutionById(acc.institutionId);
      const bankName = (acc.customInstitutionName || inst.name).toLowerCase();
      return (
        acc.nickname.toLowerCase().includes(query) ||
        bankName.includes(query) ||
        ACCOUNT_TYPE_LABELS[acc.type].toLowerCase().includes(query)
      );
    });
  }, [accounts, filter, search]);

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Consolidated Net Worth Strip */}
      <section className="balance-card-gradient rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[12.5px] text-[#9BB3AA]">Patrimônio consolidado (soma automática)</p>
          <h2 className="text-[30px] sm:text-[34px] font-bold text-[#F2F7F5] tabular-nums tracking-tight mt-1">
            {formatBRL(summary.totalNetWorth, hideBalances)}
          </h2>
          <p className="text-[12.5px] text-[#83A197] mt-1">
            {summary.includedCount} de {summary.totalCount} contas incluídas no cálculo
            <span aria-hidden="true"> · </span>
            {connectedCount > 0
              ? isSyncingBalances
                ? 'Sincronizando saldos conectados...'
                : lastSyncedAt
                  ? `Auto-sync ativo · ${formatRelativeDate(lastSyncedAt)}`
                  : `Auto-sync ativo (${connectedCount} conexão(ões))`
              : 'Atualização manual'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center shrink-0">
          {connectedCount > 0 && onSyncConnectedBalances && (
            <button
              type="button"
              disabled={isSyncingBalances}
              onClick={onSyncConnectedBalances}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#182822] hover:bg-[#1E352C] border border-[#28483C] text-[#16C784] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncingBalances ? 'animate-spin' : ''}`}
              />
              {isSyncingBalances ? 'Atualizando...' : 'Atualizar saldos'}
            </button>
          )}
          <button
            type="button"
            onClick={onAddAccount}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16C784] hover:bg-[#19D88F] active:scale-[0.98] text-[#071510] text-[13px] font-semibold transition-all whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Adicionar conta
          </button>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#141918] border border-[#202826] overflow-x-auto">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === opt.id
                  ? 'bg-[#202927] text-[#F2F7F5]'
                  : 'text-[#82948E] hover:text-[#E2EDE9]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-[270px]">
          <Search className="w-4 h-4 text-[#6D807A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar banco ou apelido..."
            aria-label="Buscar conta bancária"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#141918] border border-[#202826] text-[13.5px] text-[#F2F7F5] placeholder:text-[#5F716B] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
          />
        </div>
      </div>

      {/* Accounts Grid */}
      {filteredAccounts.length === 0 ? (
        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-10 text-center">
          <p className="text-[15px] font-medium text-[#D8E5E0]">Nenhuma conta encontrada.</p>
          <p className="text-[13px] text-[#7B8E88] mt-1">
            Cadastre seus bancos para acompanhar todos os saldos em um único lugar.
          </p>
          <button
            type="button"
            onClick={onAddAccount}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#16C784] text-[#071510] text-[13px] font-semibold"
          >
            <Plus className="w-4 h-4" />
            Nova conta bancária
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAccounts.map((acc) => {
            const inst = getInstitutionById(acc.institutionId);
            const bankDisplay =
              acc.institutionId === 'other' && acc.customInstitutionName
                ? acc.customInstitutionName
                : inst.name;
            const share =
              acc.includeInNetWorth && summary.totalNetWorth > 0
                ? (acc.balance / summary.totalNetWorth) * 100
                : 0;

            return (
              <article
                key={acc.id}
                className={`bg-[#141918] border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors duration-150 ${
                  acc.includeInNetWorth
                    ? 'border-[#202826] hover:border-[#2C3A36]'
                    : 'border-[#1B2220] opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <BankBadge
                      institutionId={acc.institutionId}
                      customName={acc.customInstitutionName}
                    />
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold text-[#F2F7F5] truncate">
                        {acc.nickname}
                      </h3>
                      <p className="text-[12px] text-[#7B8E88] truncate mt-0.5">
                        {bankDisplay}
                        <span aria-hidden="true"> · </span>
                        {ACCOUNT_TYPE_LABELS[acc.type]}
                        {acc.syncSource === 'open_finance' && (
                          <span className="text-[#16C784]"> · Open Finance</span>
                        )}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleInclude(acc.id)}
                    title={
                      acc.includeInNetWorth
                        ? 'Ocultar do patrimônio total'
                        : 'Incluir no patrimônio total'
                    }
                    aria-label={
                      acc.includeInNetWorth
                        ? `Ocultar ${acc.nickname} do patrimônio total`
                        : `Incluir ${acc.nickname} no patrimônio total`
                    }
                    className="p-2 rounded-lg text-[#7C8F89] hover:text-[#F2F7F5] hover:bg-[#1D2624] transition-colors shrink-0"
                  >
                    {acc.includeInNetWorth ? (
                      <Eye className="w-4 h-4" />
                    ) : (
                      <EyeOff className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div>
                  <p className="text-[24px] font-bold text-[#F2F7F5] tabular-nums tracking-tight">
                    {formatBRL(acc.balance, hideBalances)}
                  </p>
                  <div className="flex items-center justify-between text-[12px] text-[#7B8E88] mt-1.5 tabular-nums">
                    <span>Atualizado {formatRelativeDate(acc.lastUpdatedAt)}</span>
                    <span>
                      {acc.includeInNetWorth
                        ? `${formatPercent(share)} do total`
                        : 'Fora do cálculo'}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#1D2624] rounded-full mt-2.5 overflow-hidden">
                    <div
                      className="h-full bg-[#16C784] rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#1E2624]">
                  <button
                    type="button"
                    onClick={() => onUpdateBalance(acc)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#172822] hover:bg-[#1E362D] border border-[#234337] text-[#16C784] text-[12.5px] font-medium transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Atualizar saldo
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditAccount(acc)}
                      aria-label={`Editar ${acc.nickname}`}
                      className="p-2 rounded-lg text-[#7C8F89] hover:text-[#F2F7F5] hover:bg-[#1D2624] transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAccount(acc.id)}
                      aria-label={`Remover ${acc.nickname}`}
                      className="p-2 rounded-lg text-[#7C8F89] hover:text-[#E67C7C] hover:bg-[#261A1A] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Subtle Security Assurance Footer */}
      <div className="flex items-center gap-2.5 text-[12.5px] text-[#7D918A] pt-1">
        <ShieldCheck className="w-4 h-4 text-[#16C784] shrink-0" />
        <span>
          Nenhuma senha ou credencial bancária é solicitada ou armazenada. Contas conectadas via
          Open Finance atualizam automaticamente e recuperam o saldo real ao recarregar.
        </span>
      </div>
    </div>
  );
}
