import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import type { CreditCard, PayableBill } from '../domain/models.ts';
import type { CardSummary } from '../utils/financeEngine.ts';
import {
  buildDueAgenda,
  buildMonthGrid,
  monthKeyFromDate,
  shiftMonthKey,
} from '../utils/dueCalendar.ts';
import { formatBRL, formatMonthLabelBR, todayISODate } from '../utils/formatters.ts';
import { formatDueDateBR } from '../utils/dueCalendar.ts';

interface DueCalendarProps {
  cards: CreditCard[];
  summaries: CardSummary[];
  bills: PayableBill[];
  hideBalances: boolean;
}

const WEEKDAY_HEADERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function relativeClass(label: string): string {
  if (label === 'Vence hoje') return 'bg-[#2A2414] text-[#F5C451] border-[#5A4A22]';
  if (label.startsWith('Vencida')) return 'bg-[#2A1818] text-[#E67C7C] border-[#4A2929]';
  return 'bg-[#12262A] text-[#5ED4E6] border-[#1F5560]';
}

export function DueCalendar({ cards, summaries, bills, hideBalances }: DueCalendarProps) {
  const today = todayISODate();
  const agenda = useMemo(
    () => buildDueAgenda({ cards, summaries, bills, today }),
    [cards, summaries, bills, today]
  );
  const [monthKey, setMonthKey] = useState(() => monthKeyFromDate(today));
  const grid = useMemo(() => buildMonthGrid(monthKey), [monthKey]);
  const itemsByDate = useMemo(() => {
    const map = new Map<string, typeof agenda>();
    for (const item of agenda) {
      const list = map.get(item.dueDate) ?? [];
      list.push(item);
      map.set(item.dueDate, list);
    }
    return map;
  }, [agenda]);
  const visibleAgenda = useMemo(() => {
    const currentMonth = monthKeyFromDate(today);
    return agenda.filter((item) => {
      if (item.dueDate.startsWith(monthKey)) return true;
      return monthKey === currentMonth && item.dueDate < today;
    });
  }, [agenda, monthKey, today]);

  if (agenda.length === 0) return null;

  return (
    <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-[#F2F7F5] inline-flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[#16C784]" />
            Calendário de vencimentos
          </h2>
          <p className="text-[12.5px] text-[#9AADA6] mt-0.5">
            Veja o dia, a data e quando cada fatura ou conta precisa ser paga. Os valores vêm do banco e ficam só para consulta.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 self-start rounded-xl border border-[#232F2B] bg-[#101413] p-1">
          <button
            type="button"
            onClick={() => setMonthKey((current) => shiftMonthKey(current, -1))}
            aria-label="Mês anterior"
            className="p-1.5 rounded-lg text-[#C5D5CF] hover:bg-[#18201E]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <p className="min-w-[132px] text-center text-[12.5px] font-medium text-[#F2F7F5]">
            {formatMonthLabelBR(monthKey)}
          </p>
          <button
            type="button"
            onClick={() => setMonthKey((current) => shiftMonthKey(current, 1))}
            aria-label="Próximo mês"
            className="p-1.5 rounded-lg text-[#C5D5CF] hover:bg-[#18201E]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,280px)_1fr] gap-4">
        <div className="rounded-xl border border-[#232F2B] bg-[#101413] p-3">
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAY_HEADERS.map((label, index) => (
              <p key={`${label}-${index}`} className="text-center text-[10.5px] font-semibold text-[#9AADA6]">
                {label}
              </p>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.map((cell, index) => {
              if (!cell.isoDate || cell.day === null) {
                return <div key={`empty-${index}`} className="h-9" />;
              }
              const dueItems = itemsByDate.get(cell.isoDate) ?? [];
              const isToday = cell.isoDate === today;
              const hasDue = dueItems.length > 0;
              const hasOverdue = dueItems.some((item) => item.dueDate < today);
              const dueToday = dueItems.some((item) => item.dueDate === today);
              return (
                <div
                  key={cell.isoDate}
                  className={`h-9 rounded-lg flex flex-col items-center justify-center ${
                    hasOverdue
                      ? 'bg-[#2A1818] text-[#E67C7C] border border-[#4A2929]'
                      : dueToday
                        ? 'bg-[#2A2414] text-[#F5C451] border border-[#5A4A22]'
                        : hasDue
                          ? 'bg-[#132922] text-[#16C784] border border-[#1E3F33]'
                          : isToday
                            ? 'border border-[#234337] text-[#F2F7F5]'
                            : 'text-[#C5D5CF]'
                  }`}
                  title={hasDue ? dueItems.map((item) => item.title).join(', ') : undefined}
                >
                  <span className="text-[12px] font-semibold tabular-nums leading-none">{cell.day}</span>
                  {hasDue && (
                    <span
                      className={`mt-0.5 h-1 w-1 rounded-full ${
                        hasOverdue ? 'bg-[#E67C7C]' : dueToday ? 'bg-[#F5C451]' : 'bg-[#16C784]'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          {visibleAgenda.length === 0 ? (
            <p className="text-[13px] text-[#9AADA6] rounded-xl border border-[#232F2B] bg-[#101413] p-4">
              Nenhum vencimento neste mês.
            </p>
          ) : (
            visibleAgenda.map((item) => (
              <article key={item.id} className="rounded-xl border border-[#232F2B] bg-[#101413] p-3.5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#F2F7F5] truncate">{item.title}</p>
                    <p className="text-[12.5px] text-[#C5D5CF] mt-0.5">{item.agendaLabel}</p>
                    <p className="text-[12px] text-[#9AADA6] mt-0.5">
                      {item.weekdayLong}
                      {item.closeDate ? ` · Fechamento ${formatDueDateBR(item.closeDate)}` : ''}
                      {` · Vencimento ${item.dateLabel}`}
                    </p>
                  </div>
                  <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10.5px] font-semibold ${relativeClass(item.relativeLabel)}`}>
                      {item.relativeLabel}
                    </span>
                    <p className="text-[12px] text-[#9AADA6]">
                      Quanto pagar
                      <span className="block sm:inline sm:ml-1 text-[#F2F7F5] font-semibold tabular-nums">{formatBRL(item.amount, hideBalances)}</span>
                    </p>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
