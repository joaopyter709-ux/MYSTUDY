import { CreditCard, Plus } from 'lucide-react';
import type { CreditCard as CreditCardModel, PayableBill } from '../domain/models.ts';
import type { CardSummary } from '../utils/financeEngine.ts';
import { formatBRL, formatMonthLabelBR } from '../utils/formatters.ts';
import { formatDueAgendaLabel, formatDueDateBR, relativeDueLabel } from '../utils/dueCalendar.ts';
import { BankBadge } from './BankBadge.tsx';
import { DueCalendar } from './DueCalendar.tsx';

interface CreditCardsPanelProps {
  cards: CreditCardModel[];
  summaries: CardSummary[];
  bills?: PayableBill[];
  hideBalances: boolean;
  cardLimitTotal: number;
  cardAvailableLimit: number;
  cardSpendingTotal: number;
  currentCardStatements: number;
  futureCardInstallments: number;
  unpaidInstallmentPurchases: number;
  onAddCard: () => void;
  onAddPurchase: () => void;
  onEditCard: (card: CreditCardModel) => void;
}

export function CreditCardsPanel({
  cards,
  summaries,
  bills = [],
  hideBalances,
  cardLimitTotal,
  cardAvailableLimit,
  cardSpendingTotal,
  currentCardStatements,
  futureCardInstallments,
  unpaidInstallmentPurchases,
  onAddCard,
  onAddPurchase,
  onEditCard,
}: CreditCardsPanelProps) {
  const summaryById = new Map(summaries.map((item) => [item.cardId, item]));

  return (
    <div className="space-y-5">
      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-[#F2F7F5]">Cartões de crédito e limites disponíveis</h2>
            <p className="text-[12.5px] text-[#9AADA6] mt-0.5">
              Gastos no cartão são compromissos. O limite nunca é somado ao dinheiro em conta.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onAddPurchase} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#234337] text-[#16C784] text-[12.5px] font-medium">
              <Plus className="w-4 h-4" />
              Compra no cartão
            </button>
            <button type="button" onClick={onAddCard} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#16C784] text-[#071510] text-[12.5px] font-semibold">
              <CreditCard className="w-4 h-4" />
              Novo cartão
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {[
            { label: 'Total de gastos no cartão', value: cardSpendingTotal },
            { label: 'Valor da fatura atual', value: currentCardStatements },
            { label: 'Parcelas futuras', value: futureCardInstallments },
            { label: 'Compras parceladas em aberto', value: unpaidInstallmentPurchases },
            { label: 'Limite total', value: cardLimitTotal },
            { label: 'Limite disponível para novas compras', value: cardAvailableLimit },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-[#18201E] border border-[#232F2B] p-3.5">
              <p className="text-[12px] text-[#9AADA6]">{item.label}</p>
              <p className="text-[16px] font-semibold text-[#F2F7F5] tabular-nums mt-1">{formatBRL(item.value, hideBalances)}</p>
            </div>
          ))}
        </div>

        {cards.length === 0 ? (
          <p className="text-[13.5px] text-[#8FA19B]">Nenhum cartão conectado ainda. Cartões Open Finance aparecem aqui automaticamente, com limite e fatura reais.</p>
        ) : (
          <div className="space-y-3">
            {cards.map((card) => {
              const summary = summaryById.get(card.id);
              if (!summary) return null;
              return (
                <article key={card.id} className="rounded-xl border border-[#232F2B] bg-[#101413] p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <BankBadge institutionId={card.institutionId} customName={card.customInstitutionName} />
                      <div>
                        <h3 className="text-[14.5px] font-semibold text-[#F2F7F5]">{card.nickname}</h3>
                        <p className="text-[12px] text-[#9AADA6] mt-0.5">
                          {summary.closeDate ? `Fechamento ${formatDueDateBR(summary.closeDate)} · ` : `Fecha dia ${card.closingDay} · `}
                          Vencimento: {formatDueAgendaLabel(summary.dueDate)}
                        </p>
                        <p className="text-[12px] text-[#5ED4E6] mt-0.5">{relativeDueLabel(summary.dueDate)}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => onEditCard(card)} className="px-2.5 py-1.5 rounded-lg border border-[#26322E] text-[12px] text-[#C5D5CF]">Editar</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3 text-[12.5px]">
                    <p className="text-[#9AADA6]">Quanto pagar <span className="block text-[#F2F7F5] font-semibold tabular-nums">{formatBRL(summary.currentStatement, hideBalances)}</span></p>
                    <p className="text-[#9AADA6]">Parcelas futuras <span className="block text-[#F2F7F5] font-semibold tabular-nums">{formatBRL(summary.futureInstallments, hideBalances)}</span></p>
                    <p className="text-[#9AADA6]">Limite disponível <span className="block text-[#22B8CF] font-semibold tabular-nums">{formatBRL(summary.availableLimit, hideBalances)}</span></p>
                    <p className="text-[#9AADA6]">Limite total <span className="block text-[#F2F7F5] font-semibold tabular-nums">{formatBRL(summary.creditLimit, hideBalances)}</span></p>
                  </div>
                  {summary.openStatements.length > 0 && (
                    <p className="text-[12px] text-[#9AADA6] mt-2">
                      Faturas em aberto: {summary.openStatements.map((item) => formatMonthLabelBR(item.statementMonth)).join(', ')}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <DueCalendar cards={cards} summaries={summaries} bills={bills} hideBalances={hideBalances} />
    </div>
  );
}
