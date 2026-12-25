import type { Transaction } from '../domain/models.ts';
import { todayISODate } from './formatters.ts';

export type CashflowPeriod = 'day' | 'week' | 'month' | 'year' | 'custom';

export interface DateRange {
  from: string;
  to: string;
}

export interface CashflowPoint {
  key: string;
  label: string;
  income: number;
  expense: number;
}

export interface PeriodComparison {
  currentIncome: number;
  currentExpense: number;
  previousIncome: number;
  previousExpense: number;
  incomeDelta: number;
  expenseDelta: number;
  incomeDeltaPct: number;
  expenseDeltaPct: number;
}

export interface CashflowSummary {
  range: DateRange;
  previousRange: DateRange;
  totalIncome: number;
  totalExpense: number;
  net: number;
  series: CashflowPoint[];
  weekOverWeek: PeriodComparison;
  monthOverMonth: PeriodComparison;
}

function parseIso(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(isoDate: string, delta: number): string {
  const date = parseIso(isoDate);
  date.setDate(date.getDate() + delta);
  return toIso(date);
}

function startOfWeek(isoDate: string): string {
  const date = parseIso(isoDate);
  const weekday = date.getDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  date.setDate(date.getDate() + mondayOffset);
  return toIso(date);
}

function startOfMonth(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

function endOfMonth(isoDate: string): string {
  const date = parseIso(`${isoDate.slice(0, 7)}-01`);
  date.setMonth(date.getMonth() + 1);
  date.setDate(0);
  return toIso(date);
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseIso(to).getTime() - parseIso(from).getTime()) / 86_400_000);
}

export function resolveCashflowRange(
  period: CashflowPeriod,
  today = todayISODate(),
  customFrom?: string,
  customTo?: string
): DateRange {
  if (period === 'day') return { from: today, to: today };
  if (period === 'week') {
    const from = startOfWeek(today);
    return { from, to: addDays(from, 6) };
  }
  if (period === 'month') return { from: startOfMonth(today), to: endOfMonth(today) };
  if (period === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  const from = customFrom && /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : startOfMonth(today);
  const to = customTo && /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : today;
  return from <= to ? { from, to } : { from: to, to: from };
}

export function previousRange(range: DateRange): DateRange {
  const length = daysBetween(range.from, range.to) + 1;
  const to = addDays(range.from, -1);
  return { from: addDays(to, -(length - 1)), to };
}

function inRange(date: string, range: DateRange): boolean {
  return date >= range.from && date <= range.to;
}

function cashflowTotals(transactions: Transaction[], range: DateRange): { income: number; expense: number } {
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (!inRange(tx.date, range)) continue;
    if (tx.type === 'income') income += tx.amount;
    if (tx.type === 'expense') expense += tx.amount;
  }
  return {
    income: Math.round(income * 100) / 100,
    expense: Math.round(expense * 100) / 100,
  };
}

function pct(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function compareRanges(
  transactions: Transaction[],
  current: DateRange,
  previous: DateRange
): PeriodComparison {
  const now = cashflowTotals(transactions, current);
  const before = cashflowTotals(transactions, previous);
  return {
    currentIncome: now.income,
    currentExpense: now.expense,
    previousIncome: before.income,
    previousExpense: before.expense,
    incomeDelta: Math.round((now.income - before.income) * 100) / 100,
    expenseDelta: Math.round((now.expense - before.expense) * 100) / 100,
    incomeDeltaPct: pct(now.income, before.income),
    expenseDeltaPct: pct(now.expense, before.expense),
  };
}

function seriesKey(date: string, period: CashflowPeriod, range: DateRange): { key: string; label: string } {
  if (period === 'year' || (period === 'custom' && daysBetween(range.from, range.to) > 62)) {
    const key = date.slice(0, 7);
    return { key, label: key.slice(5) };
  }
  if (period === 'month' || period === 'week' || period === 'custom' || period === 'day') {
    return { key: date, label: date.slice(8, 10) };
  }
  return { key: date, label: date.slice(8, 10) };
}

export function buildCashflowSummary(
  transactions: Transaction[],
  period: CashflowPeriod,
  today = todayISODate(),
  customFrom?: string,
  customTo?: string
): CashflowSummary {
  const range = resolveCashflowRange(period, today, customFrom, customTo);
  const previous = previousRange(range);
  const totals = cashflowTotals(transactions, range);
  const buckets = new Map<string, CashflowPoint>();

  for (let cursor = range.from; cursor <= range.to; cursor = addDays(cursor, 1)) {
    const { key, label } = seriesKey(cursor, period, range);
    if (!buckets.has(key)) buckets.set(key, { key, label, income: 0, expense: 0 });
  }

  for (const tx of transactions) {
    if (!inRange(tx.date, range)) continue;
    const { key, label } = seriesKey(tx.date, period, range);
    const point = buckets.get(key) ?? { key, label, income: 0, expense: 0 };
    if (tx.type === 'income') point.income += tx.amount;
    if (tx.type === 'expense') point.expense += tx.amount;
    buckets.set(key, point);
  }

  const weekRange = resolveCashflowRange('week', today);
  const monthRange = resolveCashflowRange('month', today);

  return {
    range,
    previousRange: previous,
    totalIncome: totals.income,
    totalExpense: totals.expense,
    net: Math.round((totals.income - totals.expense) * 100) / 100,
    series: Array.from(buckets.values()).map((point) => ({
      ...point,
      income: Math.round(point.income * 100) / 100,
      expense: Math.round(point.expense * 100) / 100,
    })),
    weekOverWeek: compareRanges(transactions, weekRange, previousRange(weekRange)),
    monthOverMonth: compareRanges(transactions, monthRange, previousRange(monthRange)),
  };
}
