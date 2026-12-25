import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BankAccount, HistoricalSnapshot } from '../domain/models.ts';
import { getInstitutionById } from '../data/institutions.ts';
import { computeNetWorthSummary } from '../data/mockRepository.ts';
import { formatBRL, formatCompactBRL, formatPercent } from '../utils/formatters.ts';
import { BankBadge } from './BankBadge.tsx';

interface EvolutionViewProps {
  accounts: BankAccount[];
  history: HistoricalSnapshot[];
  hideBalances: boolean;
}

export function EvolutionView({ accounts, history, hideBalances }: EvolutionViewProps) {
  const summary = useMemo(() => computeNetWorthSummary(accounts), [accounts]);

  const enrichedHistory = useMemo(() => {
    return history.map((item, idx) => {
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
  }, [history, summary]);

  const growthMetrics = useMemo(() => {
    const first = enrichedHistory[0];
    const last = enrichedHistory[enrichedHistory.length - 1];
    const gain = first && last ? last.totalNetWorth - first.totalNetWorth : 0;
    const gainPct = first && first.totalNetWorth > 0 ? (gain / first.totalNetWorth) * 100 : 0;
    const avgIncome =
      enrichedHistory.length > 0
        ? enrichedHistory.reduce((s, h) => s + h.income, 0) / enrichedHistory.length
        : 0;
    const avgSaved =
      enrichedHistory.length > 0
        ? enrichedHistory.reduce((s, h) => s + h.saved, 0) / enrichedHistory.length
        : 0;
    const avgRate = avgIncome > 0 ? (avgSaved / avgIncome) * 100 : 0;
    return { gain, gainPct, avgSaved, avgRate };
  }, [enrichedHistory]);

  const byInstitution = useMemo(() => {
    const grouped = new Map<string, { id: string; name: string; balance: number; count: number }>();
    for (const acc of accounts) {
      if (!acc.includeInNetWorth) continue;
      const inst = getInstitutionById(acc.institutionId);
      const key = acc.institutionId === 'other' && acc.customInstitutionName
        ? `custom_${acc.customInstitutionName}`
        : acc.institutionId;
      const displayName =
        acc.institutionId === 'other' && acc.customInstitutionName
          ? acc.customInstitutionName
          : inst.name;
      const existing = grouped.get(key);
      if (existing) {
        existing.balance += acc.balance;
        existing.count += 1;
      } else {
        grouped.set(key, { id: acc.institutionId, name: displayName, balance: acc.balance, count: 1 });
      }
    }
    return Array.from(grouped.values()).sort((a, b) => b.balance - a.balance);
  }, [accounts]);

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="balance-card-gradient rounded-2xl p-5">
          <p className="text-[12.5px] text-[#9BB3AA]">Crescimento no período</p>
          <p className="text-[24px] font-bold text-[#F2F7F5] tabular-nums mt-1">
            {growthMetrics.gain >= 0 ? '+' : ''}
            {formatBRL(growthMetrics.gain, hideBalances)}
          </p>
          <p className="text-[12px] text-[#16C784] mt-1 tabular-nums">
            +{formatPercent(growthMetrics.gainPct)} em {enrichedHistory.length} meses
          </p>
        </div>

        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-5">
          <p className="text-[12.5px] text-[#8FA19B]">Economia média mensal</p>
          <p className="text-[24px] font-bold text-[#F2F7F5] tabular-nums mt-1">
            {formatBRL(growthMetrics.avgSaved, hideBalances)}
          </p>
          <p className="text-[12px] text-[#7B8E88] mt-1">Baseado nos registros fictícios</p>
        </div>

        <div className="bg-[#141918] border border-[#202826] rounded-2xl p-5">
          <p className="text-[12.5px] text-[#8FA19B]">Taxa média de poupança</p>
          <p className="text-[24px] font-bold text-[#22B8CF] tabular-nums mt-1">
            {formatPercent(growthMetrics.avgRate)}
          </p>
          <p className="text-[12px] text-[#7B8E88] mt-1">Da receita mensal média</p>
        </div>
      </div>

      {/* Main Net Worth Evolution Chart */}
      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold text-[#F2F7F5] mb-1">
          Curva de Evolução Patrimonial
        </h2>
        <p className="text-[12.5px] text-[#7B8E88] mb-5">
          Patrimônio total somando contas correntes, poupanças e investimentos ao longo de 2026.
        </p>

        <div className="w-full h-[270px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={enrichedHistory} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="evolGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#16C784" stopOpacity={0.44} />
                  <stop offset="100%" stopColor="#16C784" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1F2825" vertical={false} />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#7B8E88', fontSize: 12 }} />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#7B8E88', fontSize: 12 }}
                tickFormatter={(v) => (hideBalances ? '•••' : formatCompactBRL(Number(v)))}
                width={74}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as HistoricalSnapshot;
                  return (
                    <div className="rounded-xl bg-[#0F1413] border border-[#273530] px-3.5 py-2.5 text-[12.5px] shadow-xl space-y-1 tabular-nums">
                      <p className="font-semibold text-[#F2F7F5]">{label} de 2026</p>
                      <p className="text-[#16C784] font-medium">
                        Total: {formatBRL(row.totalNetWorth, hideBalances)}
                      </p>
                      <p className="text-[#9BB0A9]">
                        Investimentos: {formatBRL(row.investmentTotal, hideBalances)}
                      </p>
                      <p className="text-[#9BB0A9]">
                        Corrente + Poupança:{' '}
                        {formatBRL(row.checkingTotal + row.savingsTotal, hideBalances)}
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
                fill="url(#evolGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Cashflow Bars + Bank Concentration */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <section className="xl:col-span-7 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
          <h2 className="text-[16px] font-semibold text-[#F2F7F5] mb-1">
            Fluxo Mensal (Entradas vs. Saídas)
          </h2>
          <p className="text-[12.5px] text-[#7B8E88] mb-5">
            Comparativo mês a mês para acompanhar sua capacidade de economia.
          </p>
          <div className="w-full h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={enrichedHistory} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#1F2825" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#7B8E88', fontSize: 12 }} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#7B8E88', fontSize: 12 }}
                  tickFormatter={(v) => (hideBalances ? '•••' : formatCompactBRL(Number(v)))}
                  width={70}
                />
                <Tooltip
                  cursor={{ fill: '#1A2320' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as HistoricalSnapshot;
                    return (
                      <div className="rounded-xl bg-[#0F1413] border border-[#273530] px-3.5 py-2.5 text-[12.5px] shadow-xl space-y-1 tabular-nums">
                        <p className="font-semibold text-[#F2F7F5]">{label} de 2026</p>
                        <p className="text-[#16C784]">Receitas: {formatBRL(row.income, hideBalances)}</p>
                        <p className="text-[#22B8CF]">Despesas: {formatBRL(row.expense, hideBalances)}</p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="income" fill="#16C784" radius={[4, 4, 0, 0]} maxBarSize={20} />
                <Bar dataKey="expense" fill="#22B8CF" radius={[4, 4, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
          <h2 className="text-[16px] font-semibold text-[#F2F7F5] mb-1">
            Concentração por Instituição
          </h2>
          <p className="text-[12.5px] text-[#7B8E88] mb-4">
            Participação de cada banco no patrimônio total.
          </p>

          <div className="space-y-3.5">
            {byInstitution.map((item) => {
              const pct = summary.totalNetWorth > 0 ? (item.balance / summary.totalNetWorth) * 100 : 0;
              return (
                <div key={`${item.id}-${item.name}`} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BankBadge institutionId={item.id} customName={item.name} size="sm" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-[#EEF5F2] truncate">
                          {item.name}
                        </p>
                        <p className="text-[11.5px] text-[#72857F]">
                          {item.count} {item.count === 1 ? 'conta' : 'contas'}
                        </p>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <p className="text-[13.5px] font-semibold text-[#F2F7F5]">
                        {formatBRL(item.balance, hideBalances)}
                      </p>
                      <p className="text-[11.5px] text-[#16C784]">{formatPercent(pct)}</p>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-[#1D2624] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#16C784] rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
