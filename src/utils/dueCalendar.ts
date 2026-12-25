import type { CreditCard, PayableBill } from '../domain/models.ts';
import { resolveCardCloseDate, resolveCardDueDate, type CardSummary } from './financeEngine.ts';
import { todayISODate } from './formatters.ts';

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const WEEKDAYS_LONG = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

export interface DueAgendaItem {
  id: string;
  kind: 'card' | 'bill';
  title: string;
  dueDate: string;
  closeDate: string | null;
  amount: number;
  dayOfMonth: number;
  weekdayShort: string;
  weekdayLong: string;
  dateLabel: string;
  agendaLabel: string;
  relativeLabel: string;
}

function parseIsoDate(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [year, month, day] = isoDate.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return null;
  }
  return parsed;
}

export function weekdayShortBR(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return '';
  return WEEKDAYS_SHORT[parsed.getDay()] ?? '';
}

export function weekdayLongBR(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return '';
  return WEEKDAYS_LONG[parsed.getDay()] ?? '';
}

export function formatDueDateBR(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${parsed.getFullYear()}`;
}

export function formatDueAgendaLabel(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  return `Dia ${parsed.getDate()} · ${weekdayShortBR(isoDate)}, ${formatDueDateBR(isoDate)}`;
}

export function relativeDueLabel(isoDate: string, today = todayISODate()): string {
  const due = parseIsoDate(isoDate);
  const now = parseIsoDate(today);
  if (!due || !now) return '';
  const diffDays = Math.round((due.getTime() - now.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Vence hoje';
  if (diffDays === 1) return 'Vence em 1 dia';
  if (diffDays > 1) return `Vence em ${diffDays} dias`;
  if (diffDays === -1) return 'Vencida há 1 dia';
  return `Vencida há ${Math.abs(diffDays)} dias`;
}

export function monthKeyFromDate(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yearRaw, monthRaw] = monthKey.split('-');
  const date = new Date(Number(yearRaw), Number(monthRaw) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function buildMonthGrid(monthKey: string): Array<{ isoDate: string | null; day: number | null }> {
  const [yearRaw, monthRaw] = monthKey.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const lastDay = new Date(year, month, 0).getDate();
  const cells: Array<{ isoDate: string | null; day: number | null }> = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push({ isoDate: null, day: null });
  for (let day = 1; day <= lastDay; day += 1) {
    cells.push({
      isoDate: `${monthKey}-${String(day).padStart(2, '0')}`,
      day,
    });
  }
  while (cells.length % 7 !== 0) cells.push({ isoDate: null, day: null });
  return cells;
}

function agendaFields(dueDate: string, today: string) {
  const parsed = parseIsoDate(dueDate);
  return {
    dueDate,
    dayOfMonth: parsed?.getDate() ?? 0,
    weekdayShort: weekdayShortBR(dueDate),
    weekdayLong: weekdayLongBR(dueDate),
    dateLabel: formatDueDateBR(dueDate),
    agendaLabel: formatDueAgendaLabel(dueDate),
    relativeLabel: relativeDueLabel(dueDate, today),
  };
}

export function buildDueAgenda(params: {
  cards: CreditCard[];
  summaries: CardSummary[];
  bills: PayableBill[];
  today?: string;
}): DueAgendaItem[] {
  const today = params.today ?? todayISODate();
  const summaryById = new Map(params.summaries.map((item) => [item.cardId, item]));
  const items: DueAgendaItem[] = [];

  for (const card of params.cards) {
    const summary = summaryById.get(card.id);
    const dueDate = summary?.dueDate ?? resolveCardDueDate(card, today);
    items.push({
      id: `card:${card.id}`,
      kind: 'card',
      title: card.nickname,
      closeDate: summary?.closeDate ?? resolveCardCloseDate(card, today),
      amount: summary?.currentStatement ?? 0,
      ...agendaFields(dueDate, today),
    });
  }

  for (const bill of params.bills) {
    if (bill.status !== 'pending') continue;
    items.push({
      id: `bill:${bill.id}`,
      kind: 'bill',
      title: bill.description,
      closeDate: null,
      amount: bill.amount,
      ...agendaFields(bill.dueDate, today),
    });
  }

  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}
