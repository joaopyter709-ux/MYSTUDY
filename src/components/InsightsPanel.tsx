import type { Transaction } from '../domain/models.ts';
import { buildFinanceInsights } from '../utils/insights.ts';
import type { CashflowPeriod } from '../utils/periodAnalytics.ts';
import { formatBRL, formatPercent } from '../utils/formatters.ts';

interface InsightsPanelProps {
  transactions: Transaction[];
  hideBalances: boolean;
  period: CashflowPeriod;
  customFrom?: string;
  customTo?: string;
}

function deltaLabel(value: number, pct: number, hide: boolean, previous: number): string {
  if (previous === 0) return `${formatBRL(value, hide)} · sem base no período anterior`;
  const sign = value > 0 ? '+' : '';
  return `${sign}${formatBRL(value, hide)} (${hide ? '•••' : `${sign}${formatPercent(pct)}`})`;
}

export function InsightsPanel({
  transactions,
  hideBalances,
  period,
  customFrom,
  customTo,
}: InsightsPanelProps) {
  const insights = buildFinanceInsights(transactions, period, undefined, customFrom, customTo);

  return (
    <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="text-[16px] font-semibold text-[#F2F7F5]">Inteligência financeira</h2>
        <p className="text-[12.5px] text-[#9AADA6] mt-0.5">
          Leituras feitas só com as movimentações reais do período. Nada é estimado quando o banco não enviou histórico.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl bg-[#18201E] border border-[#232F2B] p-3.5">
          <p className="text-[12px] text-[#9AADA6]">Receitas vs. período anterior</p>
          <p className="text-[15px] font-semibold text-[#16C784] tabular-nums mt-1">
            {deltaLabel(
              insights.comparison.incomeDelta,
              insights.comparison.incomeDeltaPct,
              hideBalances,
              insights.comparison.previousIncome
            )}
          </p>
        </div>
        <div className="rounded-xl bg-[#18201E] border border-[#232F2B] p-3.5">
          <p className="text-[12px] text-[#9AADA6]">Despesas vs. período anterior</p>
          <p className="text-[15px] font-semibold text-[#E67C7C] tabular-nums mt-1">
            {deltaLabel(
              insights.comparison.expenseDelta,
              insights.comparison.expenseDeltaPct,
              hideBalances,
              insights.comparison.previousExpense
            )}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <h3 className="text-[13.5px] font-semibold text-[#F2F7F5] mb-2">Categorias com maior despesa</h3>
          {insights.topCategories.length === 0 ? (
            <p className="text-[12.5px] text-[#9AADA6]">Sem despesas reais neste período.</p>
          ) : (
            <div className="space-y-2">
              {insights.topCategories.map((item) => (
                <div key={item.category} className="flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="text-[#C5D5CF]">{item.category}</span>
                  <span className="text-[#F2F7F5] font-semibold tabular-nums">
                    {formatBRL(item.amount, hideBalances)} · {formatPercent(item.share)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div>
          <h3 className="text-[13.5px] font-semibold text-[#F2F7F5] mb-2">Gastos recorrentes e assinaturas</h3>
          {insights.recurring.length === 0 ? (
            <p className="text-[12.5px] text-[#9AADA6]">Nenhuma recorrência clara foi encontrada no histórico disponível.</p>
          ) : (
            <div className="space-y-2">
              {insights.recurring.map((item) => (
                <div key={`${item.merchant}-${item.lastDate}`} className="flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="text-[#C5D5CF] truncate">{item.merchant}</span>
                  <span className="text-[#F2F7F5] font-semibold tabular-nums">
                    {formatBRL(item.averageAmount, hideBalances)} · {item.occurrences}x
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
