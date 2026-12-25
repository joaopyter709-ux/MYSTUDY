import { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import type { BankAccount, CardInstallment, CardPurchase, CreditCard, PayableBill } from '../domain/models.ts';
import { CreditCardsPanel } from './CreditCardsPanel.tsx';
import { formatBRL, formatDateBR } from '../utils/formatters.ts';
import {
  billDueStatusLabel,
  computeWealthSummary,
  getBillDueStatus,
  sortBillsByDueDate,
} from '../utils/wealth.ts';

interface WealthViewProps {
  accounts: BankAccount[];
  bills: PayableBill[];
  creditCards: CreditCard[];
  cardPurchases: CardPurchase[];
  cardInstallments: CardInstallment[];
  hideBalances: boolean;
  onAddBill: () => void;
  onEditBill: (bill: PayableBill) => void;
  onMarkBillPaid: (billId: string) => void;
  onDeleteBill: (billId: string) => void;
  onAddCard: () => void;
  onAddCardPurchase: () => void;
  onPayStatement: (card: CreditCard) => void;
  onEditCard: (card: CreditCard) => void;
}

const KIND_LABELS: Record<PayableBill['kind'], string> = {
  bill: 'Conta',
  credit_card: 'Cartão',
  debt: 'Dívida',
  expense: 'Gasto previsto',
};

function statusClass(status: ReturnType<typeof getBillDueStatus>): string {
  if (status === 'paid') return 'bg-[#132922] text-[#16C784] border-[#1E3F33]';
  if (status === 'overdue') return 'bg-[#2A1818] text-[#E67C7C] border-[#4A2929]';
  if (status === 'due_today') return 'bg-[#2A2414] text-[#F5C451] border-[#5A4A22]';
  return 'bg-[#12262A] text-[#5ED4E6] border-[#1F5560]';
}

export function WealthView({
  accounts,
  bills,
  creditCards,
  cardPurchases,
  cardInstallments,
  hideBalances,
  onAddBill,
  onEditBill,
  onMarkBillPaid,
  onDeleteBill,
  onAddCard,
  onAddCardPurchase,
  onPayStatement,
  onEditCard,
}: WealthViewProps) {
  const [billFilter, setBillFilter] = useState<'pending' | 'paid' | 'all'>('pending');
  const summary = useMemo(
    () => computeWealthSummary(accounts, bills, creditCards, cardPurchases, cardInstallments),
    [accounts, bills, creditCards, cardPurchases, cardInstallments]
  );
  const accountMap = useMemo(() => {
    const map = new Map<string, BankAccount>();
    for (const account of accounts) map.set(account.id, account);
    return map;
  }, [accounts]);

  const visibleBills = useMemo(() => {
    const sorted = sortBillsByDueDate(bills);
    if (billFilter === 'all') return sorted;
    return sorted.filter((bill) => bill.status === billFilter);
  }, [bills, billFilter]);

  return (
    <div className="space-y-5 animate-fade-slide">
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <article className="balance-card-gradient rounded-2xl p-5">
          <p className="text-[12.5px] text-[#9BB3AA]">Patrimônio positivo</p>
          <p className="text-[24px] font-bold text-[#F2F7F5] tabular-nums mt-1">
            {formatBRL(summary.positiveWealth, hideBalances)}
          </p>
          <p className="text-[12px] text-[#9AADA6] mt-1">Dinheiro real em contas, Pix e carteiras</p>
        </article>
        <article className="bg-[#141918] border border-[#202826] rounded-2xl p-5">
          <p className="text-[12.5px] text-[#8FA19B]">Patrimônio líquido ajustado</p>
          <p className="text-[24px] font-bold text-[#16C784] tabular-nums mt-1">
            {formatBRL(summary.adjustedNetWorth, hideBalances)}
          </p>
          <p className="text-[12px] text-[#9AADA6] mt-1">Positivo menos dívidas e compromissos</p>
        </article>
        <article className="bg-[#141918] border border-[#202826] rounded-2xl p-5">
          <p className="text-[12.5px] text-[#8FA19B]">Dinheiro livre para gastar</p>
          <p className="text-[24px] font-bold text-[#22B8CF] tabular-nums mt-1">
            {formatBRL(summary.freeToSpend, hideBalances)}
          </p>
          <p className="text-[12px] text-[#9AADA6] mt-1">
            Caixa {formatBRL(summary.positiveWealth, hideBalances)} − obrigações próximas{' '}
            {formatBRL(summary.snapshot.upcomingObligations, hideBalances)}
          </p>
        </article>
        <article className="bg-[#141918] border border-[#202826] rounded-2xl p-5">
          <p className="text-[12.5px] text-[#8FA19B]">Dívidas e faturas pendentes</p>
          <p className="text-[24px] font-bold text-[#E67C7C] tabular-nums mt-1">
            {formatBRL(summary.snapshot.pendingCommitments, hideBalances)}
          </p>
          <p className="text-[12px] text-[#9AADA6] mt-1">
            {summary.pendingBillCount} pendente(s)
            {summary.overdueBillCount > 0 ? ` · ${summary.overdueBillCount} vencida(s)` : ''}
          </p>
        </article>
      </section>

      <CreditCardsPanel
        cards={creditCards}
        summaries={summary.snapshot.cards}
        hideBalances={hideBalances}
        cardLimitTotal={summary.snapshot.cardLimitTotal}
        cardAvailableLimit={summary.snapshot.cardAvailableLimit}
        cardSpendingTotal={summary.snapshot.cardSpendingTotal}
        currentCardStatements={summary.snapshot.currentCardStatements}
        futureCardInstallments={summary.snapshot.futureCardInstallments}
        unpaidInstallmentPurchases={summary.snapshot.unpaidInstallmentPurchases}
        onAddCard={onAddCard}
        onAddPurchase={onAddCardPurchase}
        onPayStatement={onPayStatement}
        onEditCard={onEditCard}
      />

      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold text-[#F2F7F5] mb-4">Composição dos ativos</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {[
            { label: 'Conta Corrente', value: summary.checkingTotal },
            { label: 'Carteira Digital', value: summary.walletTotal },
            { label: 'Poupança / Economias', value: summary.savingsTotal },
            { label: 'Investimentos', value: summary.investmentTotal },
            { label: 'Reservas e investimentos', value: summary.reservedAssets },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-[#18201E] border border-[#232F2B] p-4">
              <p className="text-[12.5px] text-[#9AADA6]">{item.label}</p>
              <p className="text-[18px] font-semibold text-[#F2F7F5] tabular-nums mt-1">
                {formatBRL(item.value, hideBalances)}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[16px] font-semibold text-[#F2F7F5]">Contas a pagar</h2>
            <p className="text-[12.5px] text-[#9AADA6] mt-0.5">
              Gastos, faturas e dívidas com vencimento, da mais próxima para a mais distante.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#101413] border border-[#202826]">
              {([
                { id: 'pending', label: 'Pendentes' },
                { id: 'paid', label: 'Pagas' },
                { id: 'all', label: 'Todas' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBillFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-medium ${
                    billFilter === opt.id ? 'bg-[#202927] text-[#F2F7F5]' : 'text-[#82948E] hover:text-[#F2F7F5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onAddBill}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13px] font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Nova conta
            </button>
          </div>
        </div>

        {visibleBills.length === 0 ? (
          <div className="rounded-xl bg-[#101413] border border-[#1E2624] p-8 text-center">
            <p className="text-[14px] text-[#B7C8C2]">Nenhuma conta a pagar neste filtro.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#1E2624]">
            {visibleBills.map((bill) => {
              const dueStatus = getBillDueStatus(bill);
              const accountName = bill.accountId
                ? accountMap.get(bill.accountId)?.nickname ?? 'Conta removida'
                : 'Sem conta vinculada';
              return (
                <div key={bill.id} className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-medium text-[#F2F7F5]">{bill.description}</p>
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10.5px] font-semibold ${statusClass(dueStatus)}`}>
                        {billDueStatusLabel(dueStatus)}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#9AADA6] mt-0.5">
                      Vence {formatDateBR(bill.dueDate)}
                      <span aria-hidden="true"> · </span>
                      {KIND_LABELS[bill.kind]}
                      <span aria-hidden="true"> · </span>
                      {bill.category}
                      <span aria-hidden="true"> · </span>
                      {accountName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[14px] font-semibold text-[#E67C7C] tabular-nums">
                      {formatBRL(bill.amount, hideBalances)}
                    </span>
                    {bill.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => onMarkBillPaid(bill.id)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#234337] text-[#16C784] hover:bg-[#172822] text-[12px] font-medium"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Marcar paga
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditBill(bill)}
                      aria-label={`Editar ${bill.description}`}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#26322E] text-[#C5D5CF] hover:bg-[#222C29] text-[12px] font-medium"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBill(bill.id)}
                      aria-label={`Excluir ${bill.description}`}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#442929] text-[#E67C7C] hover:bg-[#261A1A] text-[12px] font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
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
